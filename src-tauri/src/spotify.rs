//! Spotify Web API (PKCE OAuth) integration for fetching "Up Next" queue tracks.
//! Windows SMTC only exposes the currently playing track; this module optionally
//! connects to the user's Spotify account to show upcoming queue tracks on the deck.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const REDIRECT_PORT: u16 = 18473;
pub const REDIRECT_URI: &str = "http://127.0.0.1:18473/callback";
const SCOPES: &str = "user-read-playback-state user-read-currently-playing";
const QUEUE_POLL_INTERVAL_MS: u64 = 15_000;
const MAX_QUEUE_ITEMS: usize = 3;
const MAX_ART_CACHE: usize = 32;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueueTrack {
    pub title: String,
    pub artist: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub art_data_url: Option<String>,
    #[serde(skip)]
    pub art_bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatus {
    pub connected: bool,
    pub client_id: String,
    pub display_name: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct SpotifyTokens {
    client_id: String,
    access_token: String,
    refresh_token: String,
    expires_at_ms: u64,
    display_name: String,
}

#[derive(Default)]
struct QueueCache {
    last_track_key: String,
    last_fetch_ms: u64,
    in_flight: bool,
    generation: u64,
    tracks: Vec<QueueTrack>,
    art_by_url: HashMap<String, (Vec<u8>, Option<String>)>,
}

static TOKENS: OnceLock<Mutex<Option<SpotifyTokens>>> = OnceLock::new();
static QUEUE_CACHE: OnceLock<Mutex<QueueCache>> = OnceLock::new();

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn config_path() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("DeckForge")
        .join("spotify.json")
}

fn token_slot() -> &'static Mutex<Option<SpotifyTokens>> {
    TOKENS.get_or_init(|| {
        let loaded = std::fs::read_to_string(config_path())
            .ok()
            .and_then(|raw| serde_json::from_str::<SpotifyTokens>(&raw).ok())
            .filter(|t| !t.client_id.trim().is_empty());
        Mutex::new(loaded)
    })
}

fn queue_cache() -> &'static Mutex<QueueCache> {
    QUEUE_CACHE.get_or_init(|| Mutex::new(QueueCache::default()))
}

fn persist_tokens(tokens: &Option<SpotifyTokens>) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    match tokens {
        Some(t) => {
            let raw = serde_json::to_string_pretty(t).map_err(|e| e.to_string())?;
            crate::db::write_atomic(&path, &raw)
        }
        None => {
            let _ = std::fs::remove_file(&path);
            Ok(())
        }
    }
}

pub fn status() -> SpotifyStatus {
    let guard = token_slot().lock().unwrap_or_else(|e| e.into_inner());
    match guard.as_ref() {
        Some(t) => SpotifyStatus {
            connected: !t.refresh_token.is_empty(),
            client_id: t.client_id.clone(),
            display_name: t.display_name.clone(),
            redirect_uri: REDIRECT_URI.to_string(),
        },
        None => SpotifyStatus {
            connected: false,
            client_id: String::new(),
            display_name: String::new(),
            redirect_uri: REDIRECT_URI.to_string(),
        },
    }
}

pub fn is_connected() -> bool {
    let guard = token_slot().lock().unwrap_or_else(|e| e.into_inner());
    guard
        .as_ref()
        .map(|t| !t.refresh_token.is_empty() && !t.client_id.is_empty())
        .unwrap_or(false)
}

pub fn disconnect() -> Result<SpotifyStatus, String> {
    let saved_client_id = {
        let mut guard = token_slot().lock().unwrap_or_else(|e| e.into_inner());
        let id = guard.as_ref().map(|t| t.client_id.clone()).unwrap_or_default();
        if id.is_empty() {
            *guard = None;
            persist_tokens(&None)?;
        } else {
            let cleared = SpotifyTokens {
                client_id: id.clone(),
                ..Default::default()
            };
            *guard = Some(cleared.clone());
            persist_tokens(&Some(cleared))?;
        }
        id
    };
    if let Ok(mut cache) = queue_cache().lock() {
        cache.tracks.clear();
        cache.last_fetch_ms = 0;
        cache.last_track_key.clear();
        cache.generation = cache.generation.wrapping_add(1);
    }
    Ok(SpotifyStatus {
        connected: false,
        client_id: saved_client_id,
        display_name: String::new(),
        redirect_uri: REDIRECT_URI.to_string(),
    })
}

fn generate_verifier() -> String {
    let mut seed = Vec::with_capacity(48);
    seed.extend_from_slice(&now_ms().to_le_bytes());
    seed.extend_from_slice(&std::process::id().to_le_bytes());
    let addr = (&seed as *const Vec<u8> as usize).to_le_bytes();
    seed.extend_from_slice(&addr);
    let mut h1 = Sha256::new();
    h1.update(&seed);
    let d1 = h1.finalize();
    let mut h2 = Sha256::new();
    h2.update(d1);
    h2.update(b"deckforge-pkce-v1");
    let d2 = h2.finalize();
    let mut combined = Vec::with_capacity(64);
    combined.extend_from_slice(&d1);
    combined.extend_from_slice(&d2);
    URL_SAFE_NO_PAD.encode(combined)
}

pub(crate) fn pkce_challenge(verifier: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(hasher.finalize())
}

fn url_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub(crate) fn parse_callback_query(request_line: &str) -> (Option<String>, Option<String>, Option<String>) {
    let path = request_line.split_whitespace().nth(1).unwrap_or("");
    let query = path.split_once('?').map(|(_, q)| q).unwrap_or("");
    let mut code = None;
    let mut state = None;
    let mut error = None;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            match k {
                "code" => code = Some(v.to_string()),
                "state" => state = Some(v.to_string()),
                "error" => error = Some(v.to_string()),
                _ => {}
            }
        }
    }
    (code, state, error)
}

fn form_body(pairs: &[(&str, &str)]) -> String {
    pairs
        .iter()
        .map(|(k, v)| format!("{}={}", url_encode(k), url_encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

fn http_client() -> Result<reqwest::Client, String> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| format!("Could not build HTTP client: {e}"))
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: u64,
}

#[derive(Deserialize)]
struct MeResponse {
    #[serde(default)]
    display_name: Option<String>,
    #[serde(default)]
    id: Option<String>,
}

/// Runs the local OAuth PKCE flow in the user's browser and stores the tokens.
pub async fn connect(client_id: String) -> Result<SpotifyStatus, String> {
    let client_id = client_id.trim().to_string();
    if client_id.len() < 16 || !client_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Enter a valid Spotify Client ID from your Spotify Developer Dashboard.".into());
    }

    let verifier = generate_verifier();
    let challenge = pkce_challenge(&verifier);
    let expected_state = pkce_challenge(&format!("{verifier}-state"));

    let listener = TcpListener::bind(("127.0.0.1", REDIRECT_PORT)).map_err(|e| {
        format!("Could not listen on port {REDIRECT_PORT} for Spotify sign-in: {e}")
    })?;

    let auth_url = format!(
        "https://accounts.spotify.com/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&state={}&code_challenge_method=S256&code_challenge={}",
        url_encode(&client_id),
        url_encode(SCOPES),
        url_encode(REDIRECT_URI),
        url_encode(&expected_state),
        url_encode(&challenge),
    );
    crate::actions::launch_app_or_url(&auth_url)?;

    let code = tauri::async_runtime::spawn_blocking(move || wait_for_callback(listener, &expected_state))
        .await
        .map_err(|e| e.to_string())??;

    let client = http_client()?;
    let resp = client
        .post("https://accounts.spotify.com/api/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(&[
            ("grant_type", "authorization_code"),
            ("code", code.as_str()),
            ("redirect_uri", REDIRECT_URI),
            ("client_id", client_id.as_str()),
            ("code_verifier", verifier.as_str()),
        ]))
        .send()
        .await
        .map_err(|e| format!("Spotify token exchange failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Spotify rejected sign-in ({status}): {body}"));
    }

    let token_data: TokenResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid Spotify token response: {e}"))?;
    let refresh_token = token_data
        .refresh_token
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Spotify did not return a refresh token.".to_string())?;
    let expires_at_ms = now_ms().saturating_add(token_data.expires_in.saturating_sub(60) * 1000);

    let display_name = match client
        .get("https://api.spotify.com/v1/me")
        .bearer_auth(&token_data.access_token)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r
            .json::<MeResponse>()
            .await
            .ok()
            .and_then(|me| me.display_name.or(me.id))
            .unwrap_or_else(|| "Spotify Account".into()),
        _ => "Spotify Account".into(),
    };

    let stored = SpotifyTokens {
        client_id: client_id.clone(),
        access_token: token_data.access_token,
        refresh_token,
        expires_at_ms,
        display_name: display_name.clone(),
    };
    {
        let mut guard = token_slot().lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(stored.clone());
        persist_tokens(&Some(stored))?;
    }
    if let Ok(mut cache) = queue_cache().lock() {
        cache.last_fetch_ms = 0;
        cache.tracks.clear();
        cache.generation = cache.generation.wrapping_add(1);
    }

    Ok(SpotifyStatus {
        connected: true,
        client_id,
        display_name,
        redirect_uri: REDIRECT_URI.to_string(),
    })
}

fn wait_for_callback(listener: TcpListener, expected_state: &str) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = std::time::Instant::now() + Duration::from_secs(120);
    loop {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let (code, state, error) = parse_callback_query(first_line);
                if let Some(err) = error {
                    let body = format!("<html><body style='font-family:sans-serif;background:#111;color:#eee;padding:40px'><h2>Spotify connection cancelled</h2><p>{err}</p></body></html>");
                    let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                    return Err(format!("Spotify sign-in was cancelled ({err})."));
                }
                if state.as_deref() != Some(expected_state) {
                    let body = "<html><body style='font-family:sans-serif;background:#111;color:#eee;padding:40px'><h2>State mismatch</h2><p>Please try connecting again from DeckForge.</p></body></html>";
                    let _ = write!(stream, "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                    return Err("Spotify sign-in state mismatch. Please try again.".into());
                }
                if let Some(code) = code {
                    let body = "<html><body style='font-family:sans-serif;background:#0e111a;color:#f4f5fa;padding:40px;text-align:center'><h2>Connected to DeckForge</h2><p>Spotify Up Next queue is now active. You can close this tab.</p></body></html>";
                    let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                    return Ok(code);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if std::time::Instant::now() >= deadline {
                    return Err("Timed out waiting for Spotify sign-in in your browser.".into());
                }
                std::thread::sleep(Duration::from_millis(120));
            }
            Err(e) => return Err(format!("Spotify callback failed: {e}")),
        }
    }
}

#[derive(Deserialize)]
struct QueueResponse {
    #[serde(default)]
    queue: Vec<QueueItem>,
}

#[derive(Deserialize)]
struct QueueItem {
    #[serde(default)]
    name: String,
    #[serde(default)]
    artists: Vec<ArtistItem>,
    #[serde(default)]
    album: Option<AlbumItem>,
}

#[derive(Deserialize)]
struct ArtistItem {
    #[serde(default)]
    name: String,
}

#[derive(Deserialize)]
struct AlbumItem {
    #[serde(default)]
    images: Vec<ImageItem>,
}

#[derive(Deserialize)]
struct ImageItem {
    url: String,
    #[serde(default)]
    width: u32,
}

pub(crate) fn parse_queue_json(raw: &str) -> Vec<(String, String, Option<String>)> {
    let Ok(parsed) = serde_json::from_str::<QueueResponse>(raw) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in parsed.queue {
        let title = item.name.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let artist = item
            .artists
            .iter()
            .map(|a| a.name.trim())
            .filter(|a| !a.is_empty())
            .collect::<Vec<_>>()
            .join(", ");
        // Pick the smallest non-empty album art image >= 64px (usually 300px or 64px).
        let art_url = item.album.and_then(|alb| {
            alb.images
                .into_iter()
                .filter(|img| !img.url.is_empty())
                .min_by_key(|img| if img.width == 0 { 9999 } else { img.width.abs_diff(160) })
                .map(|img| img.url)
        });
        out.push((title, artist, art_url));
        if out.len() >= MAX_QUEUE_ITEMS {
            break;
        }
    }
    out
}

fn replace_if_current(slot: &mut Option<SpotifyTokens>, previous: &SpotifyTokens, updated: SpotifyTokens) -> bool {
    if slot.as_ref() != Some(previous) { return false; }
    *slot = Some(updated);
    true
}

async fn ensure_access_token(client: &reqwest::Client) -> Option<String> {
    let current = {
        let guard = token_slot().lock().unwrap_or_else(|e| e.into_inner());
        guard.clone()?
    };
    if current.refresh_token.is_empty() || current.client_id.is_empty() {
        return None;
    }
    if !current.access_token.is_empty() && now_ms() < current.expires_at_ms {
        return Some(current.access_token);
    }
    let resp = client
        .post("https://accounts.spotify.com/api/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", current.refresh_token.as_str()),
            ("client_id", current.client_id.as_str()),
        ]))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let data: TokenResponse = resp.json().await.ok()?;
    let updated = SpotifyTokens {
        client_id: current.client_id.clone(),
        access_token: data.access_token.clone(),
        refresh_token: data.refresh_token.filter(|s| !s.is_empty()).unwrap_or_else(|| current.refresh_token.clone()),
        expires_at_ms: now_ms().saturating_add(data.expires_in.saturating_sub(60) * 1000),
        display_name: current.display_name.clone(),
    };
    if let Ok(mut guard) = token_slot().lock() {
        // Disconnect or a new login may have happened during the network request.
        if !replace_if_current(&mut guard, &current, updated.clone()) { return None; }
        let _ = persist_tokens(&Some(updated));
        return Some(data.access_token);
    }
    None
}

/// Returns cached tracks immediately; network refreshes never block live face sampling.
pub fn fetch_queue_cached(current_track_key: &str) -> Vec<QueueTrack> {
    if !is_connected() {
        return Vec::new();
    }
    let now = now_ms();
    let (tracks, refresh) = {
        let mut cache = queue_cache().lock().unwrap_or_else(|e| e.into_inner());
        if cache.last_track_key != current_track_key {
            cache.last_track_key = current_track_key.to_string();
            cache.last_fetch_ms = 0;
            cache.tracks.clear();
            cache.generation = cache.generation.wrapping_add(1);
        }
        let refresh = if !cache.in_flight && now.saturating_sub(cache.last_fetch_ms) >= QUEUE_POLL_INTERVAL_MS {
            cache.in_flight = true;
            cache.last_fetch_ms = now;
            Some(cache.generation)
        } else { None };
        (cache.tracks.clone(), refresh)
    };
    if let Some(generation) = refresh {
        tauri::async_runtime::spawn(async move {
            let fetched = fetch_queue_live().await;
            let mut cache = queue_cache().lock().unwrap_or_else(|e| e.into_inner());
            cache.in_flight = false;
            if cache.generation == generation {
                if let Some(tracks) = fetched { cache.tracks = tracks; }
            }
        });
    }
    tracks
}

async fn fetch_queue_live() -> Option<Vec<QueueTrack>> {
    let client = http_client().ok()?;
    let token = ensure_access_token(&client).await?;
    let resp = client
        .get("https://api.spotify.com/v1/me/player/queue")
        .bearer_auth(&token)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    let items = parse_queue_json(&body);
    let mut result = Vec::with_capacity(items.len());
    for (title, artist, art_url) in items {
        let (art_bytes, art_data_url) = if let Some(url) = art_url {
            let cached = queue_cache()
                .lock()
                .ok()
                .and_then(|c| c.art_by_url.get(&url).cloned());
            if let Some(hit) = cached {
                hit
            } else if let Ok(r) = client.get(&url).send().await {
                if r.status().is_success() {
                    if let Ok(bytes) = r.bytes().await {
                        let raw = bytes.to_vec();
                        let preview = crate::media::art_preview_data_url(&raw);
                        if let Ok(mut c) = queue_cache().lock() {
                            if c.art_by_url.len() >= MAX_ART_CACHE {
                                c.art_by_url.clear();
                            }
                            c.art_by_url.insert(url, (raw.clone(), preview.clone()));
                        }
                        (raw, preview)
                    } else {
                        (Vec::new(), None)
                    }
                } else {
                    (Vec::new(), None)
                }
            } else {
                (Vec::new(), None)
            }
        } else {
            (Vec::new(), None)
        };
        result.push(QueueTrack {
            title,
            artist,
            art_data_url,
            art_bytes,
        });
    }
    Some(result)
}

#[tauri::command]
pub fn get_spotify_status() -> SpotifyStatus {
    status()
}

#[tauri::command]
pub async fn connect_spotify(client_id: String) -> Result<SpotifyStatus, String> {
    connect(client_id).await
}

#[tauri::command]
pub fn disconnect_spotify() -> Result<SpotifyStatus, String> {
    disconnect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn late_refresh_cannot_restore_a_disconnected_or_replaced_login() {
        let old = SpotifyTokens { client_id: "old".into(), refresh_token: "secret".into(), ..Default::default() };
        let fresh = SpotifyTokens { client_id: "new".into(), refresh_token: "different".into(), ..Default::default() };
        let mut disconnected = Some(SpotifyTokens { client_id: "old".into(), ..Default::default() });
        assert!(!replace_if_current(&mut disconnected, &old, fresh.clone()));
        assert_eq!(disconnected.as_ref().unwrap().refresh_token, "");
        let mut replaced = Some(fresh.clone());
        assert!(!replace_if_current(&mut replaced, &old, old.clone()));
        assert_eq!(replaced, Some(fresh));
    }

    #[test]
    fn pkce_challenge_matches_rfc7636_vector() {
        // RFC 7636 Appendix B test vector
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        assert_eq!(pkce_challenge(verifier), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn callback_query_extracts_code_and_state() {
        let (code, state, err) = parse_callback_query("GET /callback?code=abc123&state=xyz HTTP/1.1");
        assert_eq!(code.as_deref(), Some("abc123"));
        assert_eq!(state.as_deref(), Some("xyz"));
        assert!(err.is_none());
    }

    #[test]
    fn queue_json_parses_top_three_tracks_and_picks_medium_art() {
        let json = r#"{
            "queue": [
                {
                    "name": "Blinding Lights",
                    "artists": [{"name": "The Weeknd"}],
                    "album": {"images": [{"url": "https://i.scdn.co/640", "width": 640}, {"url": "https://i.scdn.co/300", "width": 300}]}
                },
                {
                    "name": "Starboy",
                    "artists": [{"name": "The Weeknd"}, {"name": "Daft Punk"}],
                    "album": {"images": [{"url": "https://i.scdn.co/64", "width": 64}]}
                },
                {"name": "Third Track", "artists": [{"name": "Artist 3"}]},
                {"name": "Fourth Track", "artists": [{"name": "Artist 4"}]}
            ]
        }"#;
        let parsed = parse_queue_json(json);
        assert_eq!(parsed.len(), 3);
        assert_eq!(parsed[0].0, "Blinding Lights");
        assert_eq!(parsed[0].1, "The Weeknd");
        assert_eq!(parsed[0].2.as_deref(), Some("https://i.scdn.co/300"));
        assert_eq!(parsed[1].1, "The Weeknd, Daft Punk");
        assert_eq!(parsed[1].2.as_deref(), Some("https://i.scdn.co/64"));
    }
}
