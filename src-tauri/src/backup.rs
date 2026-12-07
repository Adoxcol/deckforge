use super::*;
use std::collections::BTreeSet;

const MAX_BACKUP_BYTES: usize = 96 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProfileBackup {
    kind: String,
    version: u32,
    profiles: Vec<Profile>,
    macros: Vec<MacroSequence>,
    media: Vec<media::MediaBackup>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    app_rules: Vec<AutoSwitchRule>,
    #[serde(default)]
    settings: Option<BackupSettings>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredBackup {
    profiles: Vec<Profile>,
    macros: Vec<MacroSequence>,
    media_library: Vec<MediaPreview>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    app_rules: Vec<AutoSwitchRule>,
    settings: Option<BackupSettings>,
    media_ids: std::collections::HashMap<String, String>,
}

fn media_ids(profiles: &[Profile]) -> BTreeSet<String> {
    profiles.iter().flat_map(|p| &p.pages).flat_map(|p| {
        p.keys.iter().filter_map(|k| k.media.as_ref())
            .chain(p.touch_zones.iter().filter_map(|z| z.media.as_ref()))
            .chain(p.strip_media.as_ref()).map(|m| m.media_id.clone())
    }).collect()
}

fn validate(backup: &ProfileBackup) -> Result<(), String> {
    if !matches!(backup.kind.as_str(), "deckforge.profiles-backup" | "deckforge.profile-pack") || !matches!(backup.version, 1 | 2) {
        return Err("Unsupported backup format or version".into());
    }
    if backup.kind == "deckforge.profile-pack" && (backup.profiles.len() != 1 || backup.version != 1 || backup.settings.is_some()) {
        return Err("A profile pack must contain one profile".into());
    }
    if backup.app_rules.len() > 50 || (backup.version == 1 && backup.kind != "deckforge.profile-pack" && !backup.app_rules.is_empty()) {
        return Err("Invalid app rules in backup".into());
    }
    if backup.profiles.is_empty() || backup.profiles.len() > 256 || backup.macros.len() > 1024 || backup.media.len() > 256 {
        return Err("Backup exceeds profile, macro or media limits, or contains no profiles".into());
    }
    if backup.version == 2 && backup.settings.is_none() { return Err("Complete backup is missing its settings".into()); }
    if let Some(settings) = &backup.settings { settings.validate()?; }
    let mut ids = BTreeSet::new();
    for p in &backup.profiles {
        if p.id.is_empty() || !ids.insert(&p.id) || p.pages.is_empty() || p.pages.len() > 256 {
            return Err("Invalid or duplicate profile ID, or invalid page count".into());
        }
        let mut pages = BTreeSet::new();
        for page in &p.pages {
            if page.id.is_empty() || !pages.insert(&page.id) || page.keys.is_empty() || page.keys.len() > 128
                || page.touch_zones.len() > 128 || page.encoders.len() > 128 {
                return Err("Invalid page ID or control count".into());
            }
        }
    }
    for rule in &backup.app_rules {
        if rule.process_name.trim().is_empty() || !backup.profiles.iter().any(|profile| {
            profile.id == rule.target_profile_id && (rule.target_page_id.is_empty() || profile.pages.iter().any(|page| page.id == rule.target_page_id))
        }) { return Err("Profile pack has an invalid app rule".into()); }
    }
    let mut macros = BTreeSet::new();
    for m in &backup.macros {
        if m.id.is_empty() || !macros.insert(&m.id) || m.steps.len() > 256 {
            return Err("Invalid macro ID or step count".into());
        }
    }
    let assets: BTreeSet<_> = backup.media.iter().map(|m| m.id.clone()).collect();
    if assets.len() != backup.media.len() || !media_ids(&backup.profiles).is_subset(&assets) || (backup.version == 1 && assets != media_ids(&backup.profiles)) {
        return Err("Backup media does not match its profile references".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn export_profiles_backup(profiles: Vec<Profile>, macros: Vec<MacroSequence>, app_rules: Vec<AutoSwitchRule>, ui: std::collections::BTreeMap<String, String>, state: State<'_, SharedState>) -> Result<String, String> {
    let obs = state.lock_safe().obs.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let settings = BackupSettings { obs, game_mode: game_mode::config(), startup_profile_id: startup_profile::load(), launch_at_login: lifecycle::get_launch_at_login()?, ui };
        let store = MediaStore::default();
        let mut ids = store.stored_ids()?;
        ids.extend(media_ids(&profiles));
        let media = store.backup(&ids)?;
        let backup = ProfileBackup { kind: "deckforge.profiles-backup".into(), version: 2, profiles, macros, media, app_rules, settings: Some(settings) };
        validate(&backup)?;
        let contents = serde_json::to_string(&backup).map_err(|e| e.to_string())?;
        if contents.len() > MAX_BACKUP_BYTES { return Err("Backup exceeds the 96 MB file limit".into()); }
        let path = commands::save_export_file(format!("deckforge-backup-{}.json", now_ms()), contents.clone())?;
        store_history(&contents).map_err(|e| format!("Backup saved to {path}, but history failed: {e}"))?;
        Ok(path)
    }).await.map_err(|e| e.to_string())?
}

fn restore(contents: &str, store: &mut MediaStore, expected_kind: &str) -> Result<RestoredBackup, String> {
    if contents.len() > MAX_BACKUP_BYTES { return Err("Backup exceeds the 96 MB file limit".into()); }
    let mut backup: ProfileBackup = serde_json::from_str(contents).map_err(|e| format!("Invalid backup: {e}"))?;
    if backup.kind != expected_kind { return Err("Choose a matching DeckForge export file".into()); }
    validate(&backup)?;
    let (ids, media_library) = store.restore_backup(&backup.media)?;
    for page in backup.profiles.iter_mut().flat_map(|p| &mut p.pages) {
        for media in page.keys.iter_mut().filter_map(|k| k.media.as_mut())
            .chain(page.touch_zones.iter_mut().filter_map(|z| z.media.as_mut()))
            .chain(page.strip_media.as_mut()) {
            media.media_id = ids[&media.media_id].clone();
        }
    }
    Ok(RestoredBackup { profiles: backup.profiles, macros: backup.macros, media_library, app_rules: backup.app_rules, settings: backup.settings, media_ids: ids })
}

/// Stages new media only; profiles are returned as editor drafts and never applied here.
#[tauri::command]
pub async fn restore_profiles_backup(contents: String, state: State<'_, SharedState>) -> Result<RestoredBackup, String> {
    let shared = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || {
        // Decoding and file writes must not hold the device worker's shared-state lock.
        let mut staged = MediaStore::default();
        let restored = restore(&contents, &mut staged, "deckforge.profiles-backup")?;
        shared.lock_safe().media.merge_restored(staged);
        Ok(restored)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn export_profile_pack(profile: Profile, macros: Vec<MacroSequence>, app_rules: Vec<AutoSwitchRule>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let media = MediaStore::default().backup(&media_ids(std::slice::from_ref(&profile)))?;
        let backup = ProfileBackup { kind: "deckforge.profile-pack".into(), version: 1, profiles: vec![profile.clone()], macros, media, app_rules, settings: None };
        validate(&backup)?;
        let contents = serde_json::to_string(&backup).map_err(|e| e.to_string())?;
        if contents.len() > MAX_BACKUP_BYTES { return Err("Profile pack exceeds the 96 MB file limit".into()); }
        commands::save_export_file(format!("deckforge-profile-{}-{}.json", profile.id, now_ms()), contents)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn restore_profile_pack(contents: String, state: State<'_, SharedState>) -> Result<RestoredBackup, String> {
    let shared = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || {
        let mut staged = MediaStore::default();
        let restored = restore(&contents, &mut staged, "deckforge.profile-pack")?;
        shared.lock_safe().media.merge_restored(staged);
        Ok(restored)
    }).await.map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSettings {
    obs: ObsSettings,
    game_mode: game_mode::GameModeConfig,
    startup_profile_id: Option<String>,
    launch_at_login: bool,
    #[serde(default)] ui: std::collections::BTreeMap<String, String>,
}
impl BackupSettings {
    fn validate(&self) -> Result<(), String> {
        if self.obs.url.len() > 2048 || self.obs.password.len() > 4096 || self.game_mode.modes.len() > 100 || self.game_mode.custom_targets.len() > 256 {
            return Err("Backup settings exceed supported limits".into());
        }
        for (key, value) in &self.ui {
            if !matches!(key.as_str(), "deckforge-media-library-v1" | "deckforge.pageTemplates.v1") || value.len() > 8 * 1024 * 1024 {
                return Err("Unsupported or oversized editor preference in backup".into());
            }
            serde_json::from_str::<serde_json::Value>(value).map_err(|_| "Invalid editor preference in backup")?;
        }
        Ok(())
    }
}

/// Preferences use the regular stores; enabled automation resumes through its normal workers.
#[tauri::command]
pub async fn restore_backup_settings(settings: BackupSettings, state: State<'_, SharedState>) -> Result<(), String> {
    settings.validate()?;
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if game_mode::is_active() || game_mode::is_busy() { return Err("Turn off Game Mode before restoring settings".into()); }
        if let Some(id) = &settings.startup_profile_id {
            if !shared.lock_safe().profiles.iter().any(|p| &p.id == id) { return Err("Restore profiles before their startup preference".into()); }
        }
        let old_obs = shared.lock_safe().obs.clone();
        let old_game = game_mode::config();
        let old_startup = startup_profile::load();
        let old_login = lifecycle::get_launch_at_login()?;
        let result = (|| {
            settings.obs.save()?;
            game_mode::save_config(settings.game_mode.clone())?;
            startup_profile::save(settings.startup_profile_id.as_deref())?;
            if settings.launch_at_login != old_login { lifecycle::set_launch_at_login(settings.launch_at_login)?; }
            Ok::<(), String>(())
        })();
        if let Err(error) = result {
            let mut failures = Vec::new();
            for result in [old_obs.save(), game_mode::save_config(old_game).map(|_| ()), startup_profile::save(old_startup.as_deref()), lifecycle::set_launch_at_login(old_login).map(|_| ())] {
                if let Err(e) = result { failures.push(e); }
            }
            return Err(if failures.is_empty() { format!("Settings were not restored: {error}. Previous settings recovered.") }
                else { format!("Settings restore failed: {error}. Recovery also failed: {}. Use the pre-restore backup.", failures.join("; ")) });
        }
        shared.lock_safe().obs = settings.obs;
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupHistoryEntry { id: String, created_at_ms: u64, bytes: u64 }
fn history_dir() -> std::path::PathBuf { db::profiles_store_path().with_file_name("backup-history") }
fn history_id(id: &str) -> bool {
    id.starts_with("snapshot-") && id.ends_with(".json") && id.len() < 90 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
}
fn list_history_at(dir: &std::path::Path) -> Result<Vec<BackupHistoryEntry>, String> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    let mut rows = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let id = entry.file_name().to_string_lossy().to_string();
        if !history_id(&id) || !entry.file_type().map_err(|e| e.to_string())?.is_file() { continue; }
        let created_at_ms = id.split('-').nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
        rows.push(BackupHistoryEntry { id, created_at_ms, bytes: entry.metadata().map_err(|e| e.to_string())?.len() });
    }
    rows.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms).then_with(|| b.id.cmp(&a.id)));
    Ok(rows)
}
fn store_history(contents: &str) -> Result<(), String> {
    static LOCK: Mutex<()> = Mutex::new(());
    let _lock = LOCK.lock_safe();
    store_history_at(&history_dir(), contents)
}
fn store_history_at(dir: &std::path::Path, contents: &str) -> Result<(), String> {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let serial = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let id = format!("snapshot-{}-{}-{serial:020}.json", now_ms(), std::process::id());
    db::write_atomic(&dir.join(id), contents)?;
    for entry in list_history_at(&dir)?.into_iter().skip(5) {
        std::fs::remove_file(dir.join(entry.id)).map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub async fn list_backup_history() -> Result<Vec<BackupHistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| list_history_at(&history_dir())).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn read_backup_history(id: String) -> Result<String, String> {
    if !history_id(&id) { return Err("Invalid backup history entry".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let path = history_dir().join(id);
        let meta = std::fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.len() > MAX_BACKUP_BYTES as u64 { return Err("Invalid or oversized backup history file".into()); }
        std::fs::read_to_string(path).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ProfileBackup {
        ProfileBackup { kind: "deckforge.profiles-backup".into(), version: 1,
            profiles: db::default_profiles(), macros: vec![], media: vec![], app_rules: vec![], settings: None }
    }

    #[test]
    fn complete_backup_round_trips_settings_rules_and_unused_media() {
        let root = std::env::temp_dir().join(format!("deckforge-complete-{}-{}", std::process::id(), now_ms()));
        let mut source = MediaStore::load_from(root.join("source"));
        let mut bytes = std::io::Cursor::new(Vec::new());
        image::DynamicImage::new_rgb8(2, 2).write_to(&mut bytes, image::ImageFormat::Png).unwrap();
        source.stage_bytes("unused", "unused.png", bytes.get_ref()).unwrap();
        let mut backup = sample();
        backup.version = 2;
        backup.settings = Some(BackupSettings {
            obs: ObsSettings { url: "ws://localhost:4455".into(), password: "test-only".into() },
            game_mode: game_mode::GameModeConfig::default(), startup_profile_id: Some(backup.profiles[0].id.clone()),
            launch_at_login: true, ui: [("deckforge-media-library-v1".into(), r#"{"favorites":["unused"],"recent":[]}"#.into())].into(),
        });
        backup.app_rules.push(AutoSwitchRule { id: "rule".into(), process_name: "app.exe".into(), window_title_contains: String::new(), target_profile_id: backup.profiles[0].id.clone(), target_page_id: backup.profiles[0].pages[0].id.clone(), priority: 1, enabled: true });
        backup.media = source.backup(&source.stored_ids().unwrap()).unwrap();
        assert!(validate(&backup).is_ok());
        let mut target = MediaStore::load_from(root.join("target"));
        let restored = restore(&serde_json::to_string(&backup).unwrap(), &mut target, "deckforge.profiles-backup").unwrap();
        assert_eq!(restored.app_rules.len(), 1);
        assert_eq!(restored.media_library.len(), 1);
        assert_ne!(restored.media_ids["unused"], "unused");
        let settings = restored.settings.unwrap();
        assert!(settings.launch_at_login);
        assert_eq!(settings.obs.password, "test-only");
        assert_eq!(settings.game_mode, backup.settings.as_ref().unwrap().game_mode);
        backup.settings = None;
        assert!(validate(&backup).is_err());
        for dir in [root.join("source"), root.join("target")] {
            for file in std::fs::read_dir(&dir).unwrap() { std::fs::remove_file(file.unwrap().path()).unwrap(); }
            std::fs::remove_dir(dir).unwrap();
        }
        std::fs::remove_dir(root).unwrap();
    }

    #[test]
    fn history_keeps_five_latest_snapshots_and_ignores_other_files() {
        let dir = std::env::temp_dir().join(format!("deckforge-history-{}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("unrelated.txt"), "keep").unwrap();
        for n in 0..12 { store_history_at(&dir, &n.to_string()).unwrap(); }
        let entries = list_history_at(&dir).unwrap();
        assert_eq!(entries.len(), 5);
        assert_eq!(std::fs::read_to_string(dir.join(&entries[0].id)).unwrap(), "11");
        assert!(dir.join("unrelated.txt").exists());
        for id in ["../secret.json", "snapshot-1/secret.json", "C:\\snapshot-1.json", "snapshot-1.json/.."] { assert!(!history_id(id)); }
        for file in std::fs::read_dir(&dir).unwrap() { std::fs::remove_file(file.unwrap().path()).unwrap(); }
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn full_backup_round_trip_remaps_key_zone_and_strip_media() {
        let root = std::env::temp_dir().join(format!("deckforge-backup-test-{}-{}", std::process::id(), now_ms()));
        let source_dir = root.join("source");
        let target_dir = root.join("target");
        let mut source = MediaStore::load_from(source_dir.clone());
        let image = image::DynamicImage::new_rgb8(4, 4);
        let mut bytes = std::io::Cursor::new(Vec::new());
        image.write_to(&mut bytes, image::ImageFormat::Png).unwrap();
        source.stage_bytes("shared-image", "picture.png", bytes.get_ref()).unwrap();
        let mut backup = sample();
        let config = db::ScreenMediaConfig { media_id: "shared-image".into(), fit: "contain".into(), loop_playback: false, speed: 1.5 };
        let page = &mut backup.profiles[0].pages[0];
        page.keys[0].media = Some(config.clone());
        page.touch_zones[0].media = Some(config.clone());
        page.strip_media = Some(config);
        backup.media = source.backup(&media_ids(&backup.profiles)).unwrap();
        assert_eq!(backup.media.len(), 1); // Shared references are bundled once.
        let mut target = MediaStore::load_from(target_dir.clone());
        let restored = restore(&serde_json::to_string(&backup).unwrap(), &mut target, "deckforge.profiles-backup").unwrap();
        let page = &restored.profiles[0].pages[0];
        let key = page.keys[0].media.as_ref().unwrap();
        assert_ne!(key.media_id, "shared-image");
        assert_eq!(page.touch_zones[0].media.as_ref().unwrap().media_id, key.media_id);
        assert_eq!(page.strip_media.as_ref().unwrap().media_id, key.media_id);
        assert_eq!(key.fit, "contain"); assert!(!key.loop_playback); assert_eq!(key.speed, 1.5);
        assert_eq!(MediaStore::load_from(target_dir.clone()).previews().len(), 1);
        backup.kind = "deckforge.profile-pack".into();
        backup.profiles.truncate(1);
        let packed = restore(&serde_json::to_string(&backup).unwrap(), &mut target, "deckforge.profile-pack").unwrap();
        assert_eq!(packed.profiles.len(), 1);
        assert_ne!(packed.profiles[0].pages[0].keys[0].media.as_ref().unwrap().media_id, "shared-image");
        assert_eq!(packed.media_library.len(), 1);
        for dir in [source_dir, target_dir] {
            for entry in std::fs::read_dir(&dir).unwrap() { std::fs::remove_file(entry.unwrap().path()).unwrap(); }
            std::fs::remove_dir(dir).unwrap();
        }
        std::fs::remove_dir(root).unwrap();
    }

    #[test]
    fn backup_rejects_unknown_versions_duplicates_and_missing_media() {
        let mut backup = sample();
        assert!(validate(&backup).is_ok());
        backup.version = 3;
        assert!(validate(&backup).is_err());
        backup.version = 1;
        backup.profiles.push(backup.profiles[0].clone());
        assert!(validate(&backup).is_err());
        backup.profiles.pop();
        backup.profiles[0].pages[0].keys[0].media = Some(db::ScreenMediaConfig {
            media_id: "missing".into(), fit: "cover".into(), loop_playback: true, speed: 1.0,
        });
        assert!(validate(&backup).is_err());
    }

    #[test]
    fn profile_pack_keeps_its_rules_and_rejects_wrong_import_type() {
        let mut pack = sample();
        pack.kind = "deckforge.profile-pack".into();
        pack.profiles.truncate(1);
        let profile = &pack.profiles[0];
        pack.app_rules.push(AutoSwitchRule {
            id: "spotify".into(), process_name: "spotify.exe".into(), window_title_contains: String::new(),
            target_profile_id: profile.id.clone(), target_page_id: profile.pages[0].id.clone(), priority: 1, enabled: true,
        });
        assert!(validate(&pack).is_ok());
        let contents = serde_json::to_string(&pack).unwrap();
        let mut store = MediaStore::load_from(std::env::temp_dir().join("deckforge-pack-empty-media"));
        let restored = restore(&contents, &mut store, "deckforge.profile-pack").unwrap();
        assert_eq!(restored.profiles.len(), 1);
        assert_eq!(restored.app_rules[0].process_name, "spotify.exe");
        assert!(restore(&contents, &mut store, "deckforge.profiles-backup").is_err());
        pack.app_rules[0].target_page_id = "deleted".into();
        assert!(validate(&pack).is_err());
    }
}
