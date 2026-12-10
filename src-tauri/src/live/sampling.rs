use super::deps::*;
use super::appearance::*;
use super::routing::LiveAction;

/// Windows media/COM calls may block. Never hold app state while sampling them.
pub(crate) fn sample_face(shared: &SharedState) -> bool {
    let (needs_apps, needs_foreground, face_needs) = {
        let guard = shared.lock_safe();
        let applied = guard.applied_layout.as_ref().map(|a| &a.page);
        sampling_needs(&guard.profiles, applied)
    };
    sample_face_with(shared, |previous| read_face(previous, needs_apps, needs_foreground, face_needs))
}

fn sampling_needs(profiles: &[db::Profile], applied: Option<&ProfilePage>) -> (bool, bool, FaceNeeds) {
    let uses_apps = |page: &ProfilePage| {
        page.keys.iter().any(|k| k.action_id.starts_with("audio.app_"))
            || page.touch_zones.iter().any(|z| z.display_source().starts_with("audio.app_"))
            || page.encoders.iter().any(|e| [&e.cw_action, &e.ccw_action, &e.push_action].iter().any(|a| a.starts_with("audio.app_")))
    };
    let uses_foreground = |page: &ProfilePage| {
        let is_target = |action: &str, param: &str| action.starts_with("audio.app_") && param.trim().eq_ignore_ascii_case(actions::app_audio::FOREGROUND_TARGET);
        page.keys.iter().any(|k| is_target(&k.action_id, &k.action_param))
            || page.touch_zones.iter().any(|z| is_target(z.display_source(), z.display_param()))
            || page.encoders.iter().any(|e| is_target(&e.cw_action, &e.cw_param) || is_target(&e.ccw_action, &e.ccw_param) || is_target(&e.push_action, &e.push_param))
    };
    // After apply, only the page on the deck needs live OS reads. Before apply,
    // the editor can show any saved page, so include all of them.
    if let Some(page) = applied {
        return (uses_apps(page), uses_foreground(page), page_face_needs(page));
    }
    profiles.iter().flat_map(|profile| &profile.pages).fold(
        (false, false, FaceNeeds::default()),
        |(apps, foreground, face), page| {
            (apps || uses_apps(page), foreground || uses_foreground(page), face.or(page_face_needs(page)))
        },
    )
}

#[cfg(test)]
mod sampling_needs_tests {
    use super::*;

    #[test]
    fn applied_page_does_not_sample_app_audio_from_other_pages() {
        let mut profiles = db::default_profiles();
        let applied = profiles[0].pages[0].clone();
        let hidden = &mut profiles[0].pages[0].keys[0];
        hidden.action_id = "audio.app_volume_up".into();
        hidden.action_param = actions::app_audio::FOREGROUND_TARGET.into();

        let (apps, foreground, _) = sampling_needs(&profiles, None);
        assert!(apps && foreground, "unapplied editor pages still need app audio");

        let (apps, foreground, _) = sampling_needs(&profiles, Some(&applied));
        assert!(!apps && !foreground, "saved pages off the deck must not trigger OS reads");

        let (apps, foreground, _) = sampling_needs(&profiles, Some(&profiles[0].pages[0]));
        assert!(apps && foreground, "an applied app-audio page still needs both reads");
    }
}

pub(crate) fn sample_face_with(
    shared: &SharedState,
    sample: impl FnOnce(&DeckFaceState) -> DeckFaceState,
) -> bool {
    let (previous, refresh_requested) = {
        let mut guard = shared.lock_safe();
        let refresh_requested = guard.sample_after_ms > 0;
        guard.sample_after_ms = 0;
        (guard.face.clone(), refresh_requested)
    };
    let mut next = sample(&previous);
    let mut guard = shared.lock_safe();
    stamp_latch(&guard, &mut next);
    let changed = next != guard.face;
    if changed {
        guard.face = next;
    }
    // Requests arriving during the OS query remain scheduled for the next pass.
    changed || refresh_requested
}

#[derive(Clone, Copy, Default)]
pub(crate) struct FaceNeeds {
    pub(crate) media: bool,
    pub(crate) audio: bool,
    pub(crate) stats: bool,
    pub(crate) batteries: bool,
}

impl FaceNeeds {
    fn or(self, other: Self) -> Self {
        Self { batteries: self.batteries || other.batteries, media: self.media || other.media, audio: self.audio || other.audio, stats: self.stats || other.stats }
    }
}

fn note_face_action(needs: &mut FaceNeeds, action: &str) {
    match action {
        "media.play_pause" | "media.now_playing" | "media.next" | "media.prev" | "media.stop" => needs.media = true,
        "audio.mute_mic" | "audio.volume_mute" | "audio.volume_up" | "audio.volume_down" => needs.audio = true,
        "sys.cpu" | "sys.ram" | "sys.clock" => needs.stats = true,
        "battery.mouse" | "battery.headset" => needs.batteries = true,
        _ => {}
    }
}

pub(crate) fn page_face_needs(page: &ProfilePage) -> FaceNeeds {
    let mut needs = FaceNeeds::default();
    for key in &page.keys {
        note_face_action(&mut needs, &key.action_id);
    }
    for zone in &page.touch_zones {
        note_face_action(&mut needs, zone.display_source());
    }
    if !page.effective_strip_mode().is_empty() && page.strip_media.is_none() {
        needs.media = true;
    }
    for encoder in &page.encoders {
        note_face_action(&mut needs, &encoder.cw_action);
        note_face_action(&mut needs, &encoder.ccw_action);
        note_face_action(&mut needs, &encoder.push_action);
    }
    needs
}

fn read_face(previous: &DeckFaceState, needs_apps: bool, needs_foreground: bool, face_needs: FaceNeeds) -> DeckFaceState {
    let _timing = performance::timer(performance::Stage::Media);
    let media_info = if face_needs.media {
        crate::actions::read_media_face_info()
    } else {
        crate::actions::MediaFaceInfo {
            playing: previous.media_playing,
            title: previous.media_title.clone(),
            artist: previous.media_artist.clone(),
            album: previous.media_album.clone(),
            source_app: previous.media_source.clone(),
            position_sec: previous.media_position_sec,
            duration_sec: previous.media_duration_sec,
        }
    };
    let playing = media_info.playing;
    let title = media_info.title;
    let (mic_muted, speaker_muted, volume_percent) = if face_needs.audio {
        let audio = read_audio_face();
        (audio.mic_muted, audio.speaker_muted, audio.volume_percent)
    } else {
        (previous.mic_muted, previous.speaker_muted, previous.volume_percent)
    };
    let (cpu_percent, ram_percent, clock) = if face_needs.stats {
        let stats = crate::actions::read_quick_stats();
        (stats.cpu_percent, stats.ram_percent, stats.clock)
    } else {
        (previous.cpu_percent, previous.ram_percent, previous.clock.clone())
    };
    let (media_art, media_art_data_url) = if !face_needs.media {
        (previous.media_art.clone(), previous.media_art_data_url.clone())
    } else if previous.media_title == title && !previous.media_art.is_empty() {
        let preview = previous
            .media_art_data_url
            .clone()
            .or_else(|| crate::media::art_preview_data_url(&previous.media_art));
        (previous.media_art.clone(), preview)
    } else if playing.is_some() {
        let art = crate::actions::read_media_art();
        let preview = if art.is_empty() {
            None
        } else if art == previous.media_art && previous.media_art_data_url.is_some() {
            previous.media_art_data_url.clone()
        } else {
            crate::media::art_preview_data_url(&art)
        };
        (art, preview)
    } else {
        (Vec::new(), None)
    };
    let media_queue = if !face_needs.media {
        previous.media_queue.clone()
    } else if playing.is_some() {
        let track_key = format!("{title}|{}", media_info.artist);
        crate::spotify::fetch_queue_cached(&track_key)
    } else {
        Vec::new()
    };
    DeckFaceState {
        timers: crate::countdown::snapshot(),
        batteries: if face_needs.batteries { crate::battery::snapshot() } else { Default::default() },
        media_playing: playing,
        media_title: title,
        media_artist: media_info.artist,
        media_album: media_info.album,
        media_source: media_info.source_app,
        media_position_sec: media_info.position_sec,
        media_duration_sec: media_info.duration_sec,
        media_queue,
        mic_muted,
        speaker_muted,
        volume_percent,
        app_audio: if needs_apps { actions::app_audio::list().ok().map(|apps| apps.into_iter().map(|app| (app.exe.clone(), app)).collect()) } else { None },
        foreground_audio_exe: if needs_foreground { foreground_window().map(|window| window.exe_name.to_lowercase()).filter(|exe| exe != "deckforge.exe") } else { None },
        game_mode: Some(game_mode::is_active()),
        game_mode_busy: game_mode::is_busy(),
        cpu_percent,
        ram_percent,
        clock,
        media_art,
        media_art_data_url,
        plugin_keys: crate::plugins::current_faces(),
        latched_keys: Vec::new(),
        latched_profile_id: String::new(),
        latched_page_id: String::new(),
    }
}

fn latch_view(latched: &std::collections::HashSet<String>, layout: Option<&AppliedLayout>) -> (Vec<u8>, String, String) {
    let Some(layout) = layout else { return (Vec::new(), String::new(), String::new()) };
    let prefix = format!("{}/{}/", layout.profile_id, layout.page.id);
    let mut keys: Vec<u8> = latched.iter().filter_map(|id| id.strip_prefix(&prefix)?.parse().ok()).collect();
    keys.sort_unstable();
    (keys, layout.profile_id.clone(), layout.page.id.clone())
}

fn stamp_latch(guard: &ManagedAppState, face: &mut DeckFaceState) {
    let (keys, profile_id, page_id) = latch_view(&guard.latched, guard.applied_layout.as_ref());
    face.latched_keys = keys;
    face.latched_profile_id = profile_id;
    face.latched_page_id = page_id;
}

/// Flips a latched key and asks the deck to repaint. Keys without Stay lit are left alone.
pub(crate) fn note_latch(shared: &SharedState, action: &LiveAction) {
    let Some(index) = action.key_index else { return };
    let mut guard = shared.lock_safe();
    let Some(layout) = guard.applied_layout.clone() else { return };
    let Some(key) = layout.page.keys.iter().find(|key| key.index == index) else { return };
    if !key.latch { return };
    let id = format!("{}/{}/{}", layout.profile_id, layout.page.id, index);
    if !guard.latched.remove(&id) {
        guard.latched.insert(id);
    }
    let (keys, profile_id, page_id) = latch_view(&guard.latched, guard.applied_layout.as_ref());
    guard.face.latched_keys = keys;
    guard.face.latched_profile_id = profile_id;
    guard.face.latched_page_id = page_id;
    guard.sample_after_ms = now_ms();
}

pub(crate) fn push_face_deltas(shared: &SharedState, app: &tauri::AppHandle) {
    let _display = DISPLAY_WRITE.lock_safe();
    let (face, reactive_target) = {
        let guard = shared.lock_safe();
        let target = if guard.layout_ready {
            guard.applied_layout.as_ref().and_then(|applied| {
                if !applied.page.encoders.iter().any(|e| e.led_reactive) {
                    return None;
                }
                let dev = guard.devices.iter().find(|d| d.id == guard.playback_device_id && d.connected)?.clone();
                let colors = effective_page_knob_colors(&applied.page, &guard.face);
                if guard.last_reactive_knob_leds.as_ref() == Some(&colors) {
                    return None;
                }
                Some((dev, colors))
            })
        } else {
            None
        };
        (guard.face.clone(), target)
    };
    let _ = app.emit("deck-face", &face);
    if let Some((dev, colors)) = reactive_target {
        let mut diags = Vec::new();
        if send_hardware_knob_leds(&dev, &colors, &mut diags).is_ok() {
            let mut guard = shared.lock_safe();
            guard.custom_knob_leds_active = true;
            guard.last_reactive_knob_leds = Some(colors);
        }
    }
    let prepared = face_delta_bursts(shared, &face);
    let Some((dev, bursts)) = prepared else {
        return;
    };
    if bursts.is_empty() {
        return;
    }
    let _ = transmit_cached_frames(shared, &dev, &bursts, write_animation_frames);
}

/// Caller holds DISPLAY_WRITE from planning through completion. Background
/// redraws retain their bindings, but failed frames must never enter the cache.
pub(crate) fn transmit_cached_frames(
    shared: &SharedState,
    dev: &DeviceDescriptor,
    bursts: &[HidBurst],
    write: impl FnOnce(&DeviceDescriptor, &[HidBurst]) -> Result<(), String>,
) -> Result<(), String> {
    let started = std::time::Instant::now();
    let result = write(dev, bursts);
    let bytes = bursts.iter().flat_map(|b| &b.reports).map(|r| r.len() as u64).sum();
    let mut guard = shared.lock_safe();
    guard.frame_cache.finish_transfer(&dev.id, result.is_ok(), bytes, started.elapsed().as_millis() as u64);
    if let Err(err) = &result {
        // Retry even if the OS face values do not change again.
        guard.sample_after_ms = now_ms().saturating_add(500);
        guard.diagnostics.push(DiagnosticEntry {
            id: format!("diag-frame-failed-{}", now_ms()), timestamp_ms: now_ms(),
            level: "warning".into(), device_id: dev.id.clone(), stage: "FRAME_TRANSFER".into(),
            message: format!("Frame transfer failed; will retry: {err}"), packet_hex: None,
        });
        let excess = guard.diagnostics.len().saturating_sub(80);
        guard.diagnostics.drain(..excess);
    }
    result
}

pub(crate) struct RenderedFaceFrame {
    pub(crate) slot: String,
    pub(crate) jpeg: Vec<u8>,
    /// Title and icon bytes mixed into the frame hash. Kept off the JPEG allocation.
    pub(crate) hash_extra: Vec<u8>,
    pub(crate) image_slot: u8,
}

/// Caller holds DISPLAY_WRITE until transmission finishes, keeping the applied
/// page and frame-cache batch stable while expensive rendering releases state.
pub(crate) fn face_delta_bursts(shared: &SharedState, face: &DeckFaceState) -> Option<(DeviceDescriptor, Vec<HidBurst>)> {
    face_delta_bursts_with(shared, face, render_face_frames)
}

pub(crate) fn face_delta_bursts_with(
    shared: &SharedState,
    face: &DeckFaceState,
    render: impl FnOnce(&DeviceDescriptor, &ProfilePage, &DeckFaceState) -> Vec<RenderedFaceFrame>,
) -> Option<(DeviceDescriptor, Vec<HidBurst>)> {
    let (dev, page) = {
        let guard = shared.lock_safe();
        if !guard.layout_ready { return None; }
        let dev = guard.devices.iter()
            .find(|d| d.connected && d.protocol_family.starts_with("CRT"))?.clone();
        (dev, guard.applied_layout.as_ref()?.page.clone())
    };
    let frames = render(&dev, &page, face);
    let pending = {
        let mut guard = shared.lock_safe();
        // Pause/disconnect may happen while rendering even though layout writes
        // are serialized by DISPLAY_WRITE. Do not stage those obsolete frames.
        if !guard.layout_ready || !guard.devices.iter().any(|d| d.id == dev.id && d.connected) {
            return None;
        }
        frames.into_iter().filter(|frame| {
            guard.frame_cache.should_transmit_parts(&dev.id, &frame.slot, &[&frame.jpeg, &frame.hash_extra]).is_some()
        }).collect::<Vec<_>>()
    };
    let bursts = pending.into_iter().map(|frame| drivers::hal::key_image_burst(&dev, frame.image_slot, &frame.jpeg)).collect();
    Some((dev, bursts))
}

fn render_face_frames(dev: &DeviceDescriptor, page: &ProfilePage, face: &DeckFaceState) -> Vec<RenderedFaceFrame> {
    let _timing = performance::timer(performance::Stage::FaceRender);
    let strip_covers_zones = page.strip_media.is_some();
    let mut bursts = Vec::new();
    let key_count = dev.keys.count as usize;
    for key in page.keys.iter().take(key_count) {
        if key.media.is_some() {
            continue;
        }
        let level = key_level_for(key, face);
        let (title, icon) = styled_key(key, face);
        let art = key_art(key, face);
        let resting = title == key.title && icon == key.icon_name && level.is_none() && art.is_none();
        if resting && !key.latch {
            continue;
        }
        let art_jpeg = art.and_then(|bytes| {
            crate::media::render_art_key(
                bytes,
                dev.keys.pixel_width,
                dev.keys.pixel_height,
                dev.keys.rotation,
                if key.show_title { Some(title.as_str()) } else { None },
            )
        });
        let jpeg = if let Some(jpeg) = art_jpeg { jpeg } else { encode_procedural_key_jpeg(
            dev.keys.pixel_width,
            dev.keys.pixel_height,
            &key.accent_color,
            &key.bg_color,
            &icon,
            if key.show_title { title.as_str() } else { "" },
            key.index,
            dev.keys.rotation,
            level,
        ) };
        let mut hash_extra = Vec::with_capacity(title.len() + icon.len());
        hash_extra.extend_from_slice(title.as_bytes());
        hash_extra.extend_from_slice(icon.as_bytes());
        let slot = format!("key-{}", key.index);
        bursts.push(RenderedFaceFrame {
            slot, hash_extra, jpeg,
            image_slot: key_image_slot(dev, key.index),
        });
    }
    if device_uses_akp05e_face(&dev) && !strip_covers_zones {
        let strip_mode = page.effective_strip_mode();
        if !strip_mode.is_empty()
            && (face.media_playing.is_some() || !face.media_art.is_empty() || !face.media_queue.is_empty())
        {
            if let Some(ts_caps) = &dev.touch_strip {
                let windows = ts_caps.zones.clamp(1, 4) as usize;
                let title = strip_now_playing_title(face).unwrap_or_default();
                let data = crate::media::NowPlayingStripData {
                    mode: strip_mode,
                    art_fit: page.effective_strip_art_fit(),
                    playing: face.media_playing == Some(true),
                    title: &title,
                    artist: &face.media_artist,
                    album: &face.media_album,
                    source: &face.media_source,
                    position_sec: face.media_position_sec,
                    duration_sec: face.media_duration_sec,
                    art: &face.media_art,
                    queue: &face.media_queue,
                    spotify_connected: crate::spotify::is_connected(),
                };
                for i in 0..windows {
                    if let Some(jpeg) = crate::media::render_now_playing_strip_window(
                        &data,
                        i as u32,
                        windows as u32,
                        AKP05E_TOUCH_WINDOW_W,
                        AKP05E_TOUCH_WINDOW_H,
                        dev.keys.rotation,
                    ) {
                        bursts.push(RenderedFaceFrame {
                            slot: format!("touch-zone-{i}"),
                            hash_extra: Vec::new(),
                            jpeg,
                            image_slot: touch_zone_image_slot(dev, i as u8),
                        });
                    }
                }
                return bursts;
            }
        }
        for zone in &page.touch_zones {
            if zone.media.is_some() {
                continue;
            }
            let value = styled_zone_value(zone, face);
            let art = zone_art(zone, face);
            let is_media_zone = matches!(zone.display_source(), "media.now_playing" | "media.play_pause");
            if value == zone.value_text
                && art.is_none()
                && !is_media_zone
                && strip_mode.is_empty()
                && zone.widget.is_none()
                && !zone.display_source().starts_with("battery.")
            {
                continue;
            }
            let jpeg = art
                .and_then(|bytes| {
                    crate::media::render_art_zone(
                        bytes,
                        AKP05E_TOUCH_WINDOW_W,
                        AKP05E_TOUCH_WINDOW_H,
                        dev.keys.rotation,
                        zone.display_style(),
                        &zone.label,
                        &value,
                        &zone.accent_color,
                    )
                })
                .unwrap_or_else(|| {
                    crate::drivers::akp05e_protocol::encode_touch_widget_jpeg(
                        AKP05E_TOUCH_WINDOW_W,
                        AKP05E_TOUCH_WINDOW_H,
                        &[(zone.label.clone(), value.clone(), zone.accent_color.clone())],
                        dev.keys.rotation,
                        zone.display_style(),
                        zone_level(zone, face),
                    )
                });
            let slot = format!("touch-zone-{}", zone.index);
            bursts.push(RenderedFaceFrame {
                slot, hash_extra: Vec::new(), jpeg,
                image_slot: touch_zone_image_slot(dev, zone.index),
            });
        }
    }
    bursts
}

#[cfg(test)]
mod widget_render_tests {
    use super::*;
    #[test]
    fn explicit_widget_redraws_when_reading_returns_to_fallback() {
        let dev = builtin_device_catalog().into_iter().find(|d| device_uses_akp05e_face(d)).unwrap();
        let mut page = db::default_profiles()[0].pages[0].clone();
        page.keys.clear();
        page.touch_zones.truncate(1);
        let zone = &mut page.touch_zones[0];
        zone.widget = Some(db::TouchWidgetConfig { source: "battery.mouse".into(), param: String::new(), style: "bar".into() });
        zone.value_text = "Unavailable".into();
        zone.tap_action_id = "none".into();
        let mut face = DeckFaceState::default();
        face.batteries.mouse.percent = Some(73);
        let ready = render_face_frames(&dev, &page, &face);
        let missing = render_face_frames(&dev, &page, &DeckFaceState::default());
        assert_eq!(ready.len(), 1);
        assert_eq!(missing.len(), 1, "the fallback must erase the previous percentage");
        assert_ne!(ready[0].jpeg, missing[0].jpeg);
        let (_, jobs, _) = plan_screens(&dev, &page, &face);
        assert_eq!(jobs[0].style, "bar");
        assert_eq!(jobs[0].level, Some(73));
    }

    fn tiny_png() -> Vec<u8> {
        let mut img = image::RgbaImage::from_pixel(16, 16, image::Rgba([220, 40, 120, 255]));
        for y in 0..8 {
            for x in 0..8 {
                img.put_pixel(x, y, image::Rgba([30, 180, 255, 255]));
            }
        }
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut out, image::ImageFormat::Png)
            .unwrap();
        out.into_inner()
    }

    #[test]
    fn now_playing_touch_zone_renders_art_in_card_and_cover_styles_and_restores_text_when_stopped() {
        let dev = builtin_device_catalog().into_iter().find(|d| device_uses_akp05e_face(d)).unwrap();
        let mut page = db::default_profiles()[0].pages[0].clone();
        page.keys.clear();
        page.touch_zones.truncate(1);
        let zone = &mut page.touch_zones[0];
        zone.widget = Some(db::TouchWidgetConfig {
            source: "media.now_playing".into(),
            param: String::new(),
            style: "card".into(),
        });
        zone.label = "NOW PLAYING".into();
        zone.value_text = "Unavailable".into();

        let png = tiny_png();
        let mut face = DeckFaceState::default();
        face.media_playing = Some(true);
        face.media_title = "Starlight".into();
        face.media_art = png.clone();

        let card_frames = render_face_frames(&dev, &page, &face);
        assert_eq!(card_frames.len(), 1);
        let (_, card_jobs, _) = plan_screens(&dev, &page, &face);
        assert_eq!(card_jobs[0].art.as_deref(), Some(png.as_slice()));

        page.touch_zones[0].widget.as_mut().unwrap().style = "cover".into();
        let cover_frames = render_face_frames(&dev, &page, &face);
        assert_eq!(cover_frames.len(), 1);
        assert_ne!(card_frames[0].jpeg, cover_frames[0].jpeg, "cover and card styles must render differently");

        page.touch_zones[0].widget.as_mut().unwrap().style = "minimal".into();
        let (_, minimal_jobs, _) = plan_screens(&dev, &page, &face);
        assert!(minimal_jobs[0].art.is_none(), "minimal style stays text-only");

        page.touch_zones[0].widget.as_mut().unwrap().style = "card".into();
        let stopped_frames = render_face_frames(&dev, &page, &DeckFaceState::default());
        assert_eq!(stopped_frames.len(), 1, "stopping playback must redraw the zone fallback");
        assert_ne!(card_frames[0].jpeg, stopped_frames[0].jpeg);
    }

    #[test]
    fn strip_now_playing_samples_media_renders_all_windows_and_restores_zones_when_stopped() {
        let dev = builtin_device_catalog().into_iter().find(|d| device_uses_akp05e_face(d)).unwrap();
        let mut page = db::default_profiles()[0].pages[0].clone();
        page.keys.clear();
        page.strip_media = None;
        page.strip_now_playing = true;
        for z in &mut page.touch_zones {
            z.tap_action_id = "none".into();
            z.widget = None;
        }
        assert!(page_face_needs(&page).media, "strip_now_playing must trigger media sampling");

        let png = tiny_png();
        let preview = crate::media::art_preview_data_url(&png).unwrap();
        assert!(preview.starts_with("data:image/jpeg;base64,"));

        let mut face = DeckFaceState::default();
        face.media_playing = Some(true);
        face.media_title = "Midnight City".into();
        face.media_artist = "M83".into();
        face.media_album = "Hurry Up".into();
        face.media_source = "Spotify".into();
        face.media_position_sec = Some(84);
        face.media_duration_sec = Some(243);
        face.media_art = png.clone();
        face.media_queue = vec![
            crate::spotify::QueueTrack {
                title: "Wait".into(),
                artist: "M83".into(),
                art_data_url: Some(preview.clone()),
                art_bytes: png.clone(),
            },
            crate::spotify::QueueTrack {
                title: "Outro".into(),
                artist: "M83".into(),
                art_data_url: None,
                art_bytes: Vec::new(),
            },
        ];

        let (_, _, strip_job) = plan_screens(&dev, &page, &face);
        let strip_job = strip_job.expect("strip_now_playing should plan a StripJob when art is present");
        assert!(strip_job.media_id.is_none());
        let np = strip_job.now_playing.expect("now_playing payload should be populated");
        assert_eq!(np.mode, "now_playing");
        assert_eq!(np.art.as_slice(), png.as_slice());
        assert_eq!(np.title, "Midnight City");
        assert_eq!(np.artist, "M83");
        assert_eq!(np.queue.len(), 2);

        let playing_frames = render_face_frames(&dev, &page, &face);
        assert_eq!(playing_frames.len(), 4, "all 4 touch windows should receive Now Playing frames");

        page.strip_mode = "queue".into();
        let queue_frames = render_face_frames(&dev, &page, &face);
        assert_eq!(queue_frames.len(), 4, "all 4 touch windows should render in queue mode");
        assert_ne!(playing_frames[1].jpeg, queue_frames[1].jpeg, "queue mode window 1 shows Up Next instead of track info");

        let stopped_frames = render_face_frames(&dev, &page, &DeckFaceState::default());
        assert_eq!(stopped_frames.len(), page.touch_zones.len(), "stopping playback must restore zone cards");
        assert_ne!(playing_frames[0].jpeg, stopped_frames[0].jpeg);
    }
}
