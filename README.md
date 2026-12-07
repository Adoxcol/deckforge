# DeckForge (`OpenStreamDeck`)

Open-source universal Stream Deck & Stream Dock desktop controller built with **Tauri v2**, **Rust**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **HIDAPI (`windows-native`)**.

**Website:** [deckforge.adoxcol.com](https://deckforge.adoxcol.com) · **Download:** [latest release](https://github.com/Adoxcol/deckforge/releases/latest)

## Highlights
- **Verified Ajazz AKP05E Pro (`VID_0300&PID_3013`, V4 1024-Byte Payload Protocol)**:
  - Hardware-verified `1025`-byte (`0x401`) HID output report framing (`CRT\0\0HAN`, `CRT\0\0LIG`, `CRT\0\0BAT`, `CRT\0\0DRA`, `CRT\0\0STP`, `CRT\0\0CLE`) and `ACK\0\0OK` input listener (`MI_00`).
  - Anti-Freeze **SHA-256 Frame Diffing Cache** (`AntiFreezeFrameCache`) that skips redundant USB JPEG transfers when key visuals haven't changed.
  - Built-in procedural keycap & touch-strip JPEG renderer with crisp vector icons and 5×7 pixel-font labels.
- **Macro execution limits**: one chain runs at a time across hardware and UI triggers; extra starts are rejected. Chains allow up to 256 blocks and 60 seconds total. Block timeouts include retries. Use **Stop running chain** in Macro Studio to cancel waits/webhooks and prevent subsequent blocks. Already-dispatched OS actions cannot be undone.
- **Live Win32 Action & Macro Engine**:
  - Real `SendInput` keyboard shortcuts, media keys, system commands, shell launcher, URL opener, and HTTP webhook triggers.
  - Interactive **Custom Actions Builder** with live keybind recording (`● Record Keybind`).
  - Legacy `.sdProfile` importer that scans and converts existing `Stream Dock AJAZZ` profiles.
  - A **Shortcuts** catalog of ready-made Windows, editing, game-recording and browser hotkeys (each stays editable), plus OBS actions for virtual camera, replay buffer, record pause, studio transition, switch to a named scene and mute a named source.
- **Window and background lifecycle**: closing the editor hides it to the system tray and retains in-memory edits while device control continues. Use the tray to reopen or quit; Quit offers Save and quit, Discard and quit, or Cancel and waits for pending writes. Failed saves keep the app open. Turn off Game Mode before quitting. Settings → General offers opt-in Windows sign-in launch in the tray. Unsaved profile edits are periodically stored as a recovery draft; after an unexpected exit, startup offers to restore or discard it. Save important changes before restarting Windows.
- **Saved layouts**: startup preserves existing pages and bindings without guessing which are defaults. Legacy profile arrays remain readable; the first explicit save upgrades only the storage container to schema version 1 and keeps the original bytes in `profiles.pre-v1-N.json` beside `profiles.json`. Corrupt or unsupported newer stores are not overwritten. Older DeckForge builds do not understand the versioned container; keep the backup if downgrading.
- **Sharing**: export a portable profile pack with its macros, app switching rules, pictures, and animations to `Documents\DeckForge Exports`, then import it on another PC. Older media-free profile files remain importable. Game Modes can also be shared; imported modes use the same protected-program list as your own.
- **Game Mode**: build your own modes from what is actually running on your PC (open apps, background processes, services), optionally switch to one of the power plans installed on it, and have everything put back afterwards. Nothing is closed until you pick it, and anti-cheat, drivers, audio, security software and DeckForge itself are never offered.
- **Deck reliability**: heartbeat that keeps the firmware awake, automatic reconnect and re-send after a USB drop, a status badge with a **Re-send layout** button, and explicit **Pause DeckForge / Use DeckForge** controls. If AJAZZ is detected, DeckForge releases the device and waits for you to close AJAZZ and choose **Use DeckForge**. It never terminates the vendor app. A Windows session mutex prevents a second DeckForge instance from starting device workers.

## Per-app audio controls

In the action picker, choose **App Volume Up**, **App Volume Down**, or **Mute App**. Select an app with an existing audio session, or enter its executable name (for example, `spotify.exe`). Use **Refresh apps** after starting audio playback.

For a mixer knob, assign Volume Up to clockwise, Volume Down to counterclockwise, and Mute App to push, using the same executable for all three. Steps are two percentage points, clamped to 0–100%. All accessible sessions for that executable across active playback outputs are targeted. Mixed mute states become all-muted on the next press; an all-muted app becomes unmuted. Assignments survive PID changes. Browser tabs can share the browser executable; individual tabs are not separate targets.

Choose **App in foreground** to control whichever focused app has an audio session, or choose an executable to lock the control to it. DeckForge itself is never a foreground audio target. Missing sessions report an error without falling back to master volume. Partial write failures report how many sessions changed. Live app indicators show a percentage, a range when sessions differ, or Muted / MIX (some sessions muted). Keys and touch zones update on the deck; the editor also shows app state for knobs. A single level meter is shown only when the app has one consistent volume/mute state. Background sampling runs when saved or applied profiles use app-audio actions; the open app picker refreshes independently. Missing sessions and sampling failures are shown explicitly.

## Development

```powershell
npm install
npm run tauri dev
```

### Run Hardware & Protocol Tests
```powershell
cd src-tauri
cargo test --locked -- --nocapture
```

For release validation, see [RELEASING.md](RELEASING.md).

### Media library

Select a key, touch zone, or strip and choose **Browse media library**. The library includes four original CC0 starter animations, search over saved media, favorites, and recent selections. Preview an item, then choose **Use on screen**; adjust fit, speed, and looping in the editor and choose **Apply to Device** when ready.

Upload a local image/GIF or paste a direct HTTPS media URL (up to 8 MB). Link imports run in the desktop app, use bounded downloads, and validate the actual image before saving. Imported media is saved locally for offline reuse. Favorites and recent selections stay in this installation's local browser storage; they are not included in profile backups. The **Find GIFs** tab searches Wikimedia Commons; open a result's file page to check its license before sharing it. Choosing **Use on screen** imports the original through the same media validator and saves it for offline use.

The procedural starter artwork in `src/lib/starterMedia.ts` is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). This dedication applies to the artwork; the application's code retains its repository license.


## Audio scenes

Choose **Audio Scene** in the Media actions. Name the scene, add executable names and set each app's volume and mute state, or use **Capture current mix** to replace the list with active audio sessions. Capture uses an app's highest session volume; it marks the app muted only when all its sessions are muted. Scenes are stored in the key binding, so profile exports and backups include them.

Press the assigned key to apply the scene to all sessions for those apps. Every app must have an audio session: if one is missing, no changes are made. A session that disappears or rejects a write during execution can leave a partial result; the action reports the failure and can be retried. Scenes do not launch apps or change the default audio output.

## Countdown and Pomodoro keys

Choose **Countdown / Pomodoro** in System actions. Set a timer name, focus duration and optional break duration (zero for a plain countdown). Keys with the same name share progress across pages; configure matching durations. Press to start, pause or resume, and hold to reset. An explicitly assigned hold action overrides the default reset. **Reset Timer** can also control the named timer from another key.

Remaining time appears on the key and in the editor. At completion it shows **Done!** and waits for a press to start the break or next focus round. It does not play an alarm. Timers continue with the editor hidden and reset when DeckForge exits. Configuration, not running progress, is included in exports.

## Complete backups and history

**Settings > Data & backups** exports version 2 backups with all editor profiles (including unsaved edits), macros, app-switch rules, Game Modes, OBS connection settings, startup preferences, custom page templates, and the entire local media library, including unused items, favorites and recents. Backups include the OBS password; keep them private. Existing version 1 backups and portable profile packs remain readable.

Restore adds and saves profile and macro copies, preserving references between them. The optional settings restore replaces app rules and preferences and resumes their enabled automation; without it, imported rules are disabled for review. A complete snapshot of the current setup is saved before each restore. **Backup history** retains the five newest snapshots; separately exported files remain in Documents/DeckForge Exports. Restore failures report whether profiles or settings were already restored, and the pre-restore snapshot remains available.

Limits remain 256 media items, 64 MB of encoded media and 96 MB per backup file. Installed plugin programs, external sound/script files and running timer progress are not bundled. A restore does not remove existing profiles, so repeated restores create additional copies.
