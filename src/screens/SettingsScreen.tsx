import React, { useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, Copy, Database, Info, Monitor, Music, Power, Usb } from "lucide-react";
import { deckforgeApi, isTauriRuntime } from "../bridge/tauriBridge";
import type { NavScreenId, Profile, SpotifyStatus } from "../types/deckforge";
import { BackupPanel } from "../components/BackupPanel";
import { UpdatesPanel } from "../components/UpdatesPanel";
import { ToggleSwitch } from "../components/ToggleSwitch";
import packageInfo from "../../package.json";

const sections = [
  { id: "general", name: "General", hint: "Startup and background", icon: Power },
  { id: "devices", name: "Devices & integrations", hint: "Hardware and actions", icon: Usb },
  { id: "data", name: "Data & backups", hint: "Save, export and recovery", icon: Database },
  { id: "about", name: "About", hint: "Version and support", icon: Info },
] as const;
type Section = typeof sections[number]["id"];
const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3 df-card-surface";
const action = "inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-sidebar)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] active:scale-[0.98] cursor-pointer transition-all";

export const SettingsScreen: React.FC<{ profiles: Profile[]; startupProfileId: string | null; onStartupProfileChange: (id: string | null) => Promise<void>; onNavigate: (screen: NavScreenId) => void; onOpenGuide: () => void; onBackup: () => Promise<string>; onRestore: (contents: string, includeSettings: boolean) => Promise<number> }> = ({ profiles, startupProfileId, onStartupProfileChange, onNavigate, onOpenGuide, onBackup, onRestore }) => {
  const [section, setSection] = useState<Section>("general");
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  const [startupProfileError, setStartupProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [spotify, setSpotify] = useState<SpotifyStatus | null>(null);
  const [spotifyClientId, setSpotifyClientId] = useState("");
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const desktop = isTauriRuntime();
  useEffect(() => {
    let alive = true;
    const refresh = () => { void deckforgeApi.getLaunchAtLogin().then(value => { if (alive) setLaunchAtLogin(value); })
      .catch(error => { if (alive) setError(String(error)); })
      .finally(() => { if (alive) setLoading(false); });
      void deckforgeApi.getSpotifyStatus().then(st => {
        if (!alive) return;
        setSpotify(st);
        if (st.clientId) setSpotifyClientId(st.clientId);
      }).catch(() => {}); };
    refresh();
    window.addEventListener("deckforge-settings-restored", refresh);
    return () => { alive = false; window.removeEventListener("deckforge-settings-restored", refresh); };
  }, []);
  const toggleStartup = async () => {
    setLoading(true); setError(null);
    try { setLaunchAtLogin(await deckforgeApi.setLaunchAtLogin(!launchAtLogin)); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { setLoading(false); }
  };
  const link = (label: string, screen: NavScreenId) => <button type="button" className={action} onClick={() => onNavigate(screen)}>{label}<ArrowUpRight size={14} /></button>;
  const selected = sections.find(item => item.id === section)!;
  const startupToggleId = React.useId();

  return <div className="flex-1 min-h-0 grid grid-cols-[200px_minmax(0,1fr)] md:grid-cols-[232px_minmax(0,1fr)] overflow-hidden animate-screen-in">
    <nav aria-label="Settings sections" className="min-h-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] p-4 space-y-1.5 overflow-y-auto">
      <p className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">Preferences</p>
      {sections.map(({ id, name, hint, icon: Icon }) => <button type="button" key={id} onClick={() => setSection(id)}
        aria-current={section === id ? "page" : undefined} aria-controls="settings-content"
        className={`relative w-full flex items-start gap-3 text-left rounded-lg px-3 py-2.5 border cursor-pointer active:scale-[0.99] transition-all ${section === id ? "border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]" : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-panel)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]"}`}>
        {section === id && <span aria-hidden className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[var(--accent-primary)] shadow-[0_0_8px_rgba(124,131,247,0.55)]" />}
        <Icon size={16} className={`mt-0.5 shrink-0 ${section === id ? "text-[var(--accent-text)]" : ""}`} /><span><span className="block text-xs font-semibold">{name}</span><span className="block text-[10.5px] text-[var(--text-secondary)] mt-0.5">{hint}</span></span>
      </button>)}
    </nav>
    <main id="settings-content" aria-labelledby="settings-heading" className="min-h-0 overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-5 text-xs leading-relaxed text-[var(--text-secondary)]">
        <header className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div><h1 id="settings-heading" className="text-xl font-bold tracking-tight text-[var(--text-primary)]">{selected.name}</h1><p className="text-xs mt-1">{selected.hint}</p></div>
          <span className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">{desktop ? "Desktop app" : "Browser preview"}</span>
        </header>
        {section === "general" && <div key="general" className="space-y-5 animate-fade-in">
          <section className={card} aria-labelledby="startup-heading">
            <div className="flex items-center gap-2 text-[var(--text-primary)]"><Power size={16} className="text-[var(--accent-text)]" /><h2 id="startup-heading" className="text-sm font-semibold">Windows sign-in</h2></div>
            <div className="flex items-center justify-between gap-4 rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-[var(--bg-sidebar)]/60 transition-colors">
              <label htmlFor={startupToggleId} className={`text-[13px] font-medium text-[var(--text-primary)] select-none ${desktop ? "cursor-pointer" : "cursor-default"}`}>
                Start DeckForge in the tray when I sign in
              </label>
              <ToggleSwitch
                id={startupToggleId}
                checked={launchAtLogin}
                disabled={loading || !desktop}
                ariaLabel="Start DeckForge in the tray when I sign in"
                onChange={() => void toggleStartup()}
              />
            </div>
            <p id="startup-help" className="text-xs leading-relaxed">{desktop ? "Uses this executable path. Enable from the installed app; if you move it, enable this setting again." : "This preference is available in the Windows desktop app. Browser preview does not change Windows settings."}</p>
            {loading && desktop && <p role="status" className="text-xs">Checking startup preference…</p>}
            {error && <p role="alert" className="text-xs text-[var(--status-error)]">{error}</p>}
          </section>
          <section className={card} aria-labelledby="default-profile-heading">
            <h2 id="default-profile-heading" className="text-sm font-semibold text-[var(--text-primary)]">Default profile on launch</h2>
            <select aria-label="Default profile on launch" className="df-select w-full h-9 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] bg-[var(--bg-input)] px-3 text-xs text-[var(--text-primary)] outline-none cursor-pointer transition-colors" value={startupProfileId ?? ""} onChange={async e => {
              const id = e.target.value || null;
              try { await onStartupProfileChange(id); setStartupProfileError(null); }
              catch (err) { setStartupProfileError(String(err)); }
            }}>
              <option value="">Last applied profile</option>
              {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select>
            <p className="text-xs">On the next launch, DeckForge opens this profile on page 1 and sends it when the deck connects. App switching rules may change it afterward.</p>
            {startupProfileError && <p role="alert" className="text-xs text-[var(--status-error)]">{startupProfileError}</p>}
          </section>
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Close the editor, keep the deck running</h2>
            <p className="leading-relaxed">Closing the window hides DeckForge to the system tray. Use <strong className="text-[var(--text-primary)]">Open DeckForge</strong> to return, or <strong className="text-[var(--text-primary)]">Quit DeckForge</strong> to stop device control.</p>
            <p className="text-xs">Unsaved edits remain in memory while hidden. Save before restarting Windows. Quit offers Save, Discard, or Cancel.</p>
          </section>
          <button type="button" className={action} onClick={onOpenGuide}><BookOpen size={15} />Open quick-start guide</button>
        </div>}
        {section === "devices" && <div key="devices" className="space-y-5 animate-fade-in">
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Connect and switch device control</h2>
            <p>The AKP05E Pro is the primary hardware target. Check Devices for connection status, brightness, and diagnostics.</p>
            <p className="text-xs leading-relaxed">Close AJAZZ and its tray watcher, then choose Use DeckForge in the status bar. To switch back, choose Pause DeckForge and wait for the paused status before opening AJAZZ.</p>
            {link("Open Devices", "devices")}
          </section>
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Actions and integrations</h2>
            <p>Assign shortcuts, apps, media controls, or OBS actions in the workspace. Configure OBS connection details on an OBS action.</p>
            <p className="text-xs">Discovered AJAZZ plugins are inventory only. Their vendor actions cannot run in DeckForge.</p>
            <div className="flex flex-wrap gap-2">{link("Edit actions", "workspace")}{link("Open Macro Studio", "macros")}{link("View plugin inventory", "plugins")}</div>
          </section>
          <section className={card} aria-labelledby="spotify-queue-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <Music size={16} className="text-[#35C98B]" />
                <h2 id="spotify-queue-heading" className="text-sm font-semibold">Spotify Up Next queue</h2>
              </div>
              <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                spotify?.connected
                  ? "bg-[#35C98B]/15 border-[#35C98B]/40 text-[#35C98B]"
                  : "bg-[var(--bg-sidebar)] border-[var(--border-subtle)] text-[var(--text-muted)]"
              }`}>
                {spotify?.connected ? `Connected · ${spotify.displayName || "Spotify"}` : "Not connected"}
              </span>
            </div>
            <p className="leading-relaxed">
              Windows media controls only report the current track. Connect your Spotify account to show upcoming tracks in the full-strip <strong className="text-[var(--text-primary)]">Now Playing</strong> and <strong className="text-[var(--text-primary)]">Up Next</strong> queue modes.
            </p>
            <div className="rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] p-3 space-y-2">
              <div className="text-[11px] text-[var(--text-secondary)]">
                1. Create a free app at <strong className="text-[var(--text-primary)]">developer.spotify.com/dashboard</strong> and add this Redirect URI:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)] select-all truncate">
                  {spotify?.redirectUri ?? "http://127.0.0.1:18473/callback"}
                </code>
                <button
                  type="button"
                  className={action}
                  onClick={() => {
                    void navigator.clipboard?.writeText(spotify?.redirectUri ?? "http://127.0.0.1:18473/callback");
                    setCopiedUri(true);
                    setTimeout(() => setCopiedUri(false), 1800);
                  }}
                >
                  <Copy size={13} />
                  {copiedUri ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] pt-1">
                2. Paste your Spotify Client ID below and click Connect:
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={spotifyClientId}
                  onChange={(e) => setSpotifyClientId(e.target.value)}
                  placeholder="Spotify Client ID…"
                  disabled={!desktop || spotifyBusy}
                  className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] text-xs font-mono text-[var(--text-primary)] outline-none"
                />
                {spotify?.connected ? (
                  <button
                    type="button"
                    disabled={spotifyBusy}
                    className={action}
                    onClick={async () => {
                      setSpotifyBusy(true); setSpotifyError(null);
                      try { setSpotify(await deckforgeApi.disconnectSpotify()); }
                      catch (e) { setSpotifyError(String(e)); }
                      finally { setSpotifyBusy(false); }
                    }}
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!desktop || spotifyBusy || !spotifyClientId.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#35C98B] hover:bg-[#2eb87e] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-[#0b1017] cursor-pointer transition-all"
                    onClick={async () => {
                      setSpotifyBusy(true); setSpotifyError(null);
                      try { setSpotify(await deckforgeApi.connectSpotify(spotifyClientId.trim())); }
                      catch (e) { setSpotifyError(e instanceof Error ? e.message : String(e)); }
                      finally { setSpotifyBusy(false); }
                    }}
                  >
                    {spotifyBusy ? "Waiting for browser…" : "Connect Spotify"}
                  </button>
                )}
              </div>
              {spotifyError && <p role="alert" className="text-xs text-[var(--status-error)]">{spotifyError}</p>}
            </div>
          </section>
        </div>}
        {section === "data" && <div key="data" className="space-y-5 animate-fade-in">
          <BackupPanel onBackup={onBackup} onRestore={onRestore} />
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Save locally, then apply</h2>
            <p><strong className="text-[var(--text-primary)]">Save</strong> stores profile edits on this PC. <strong className="text-[var(--text-primary)]">Apply to Device</strong> saves and sends the selected page to the deck. Browsing or editing a different page does not change the applied bindings.</p>
            <p className="text-xs">Macros, auto-switch rules, and OBS settings save as you edit. Pending or failed saves appear above the workspace with a retry control.</p>
            {link("Open workspace", "workspace")}
          </section>
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Profile sharing</h2>
            <p>Use Import and Export in the profile sidebar to share a profile and its referenced macros.</p>
            <div className="rounded-lg border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/5 p-3 text-xs text-[var(--status-warning)]">Profile export does not bundle staged images or animations. It is not a complete backup of your setup.</div>
          </section>
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Local storage and recovery</h2>
            <p className="inline-block px-2.5 py-1 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs break-all font-mono text-[var(--text-primary)]">%APPDATA%\DeckForge</p>
            <p className="text-xs leading-relaxed">The first explicit save of an older profile file preserves an original copy named profiles.pre-v1-N.json. This is a migration backup, not ongoing version history. Unsaved profile edits are copied to profile-draft.json after a short pause. After an unexpected exit, choose Restore draft or Discard. The newest edits may be lost if the process stops before the recovery write finishes; recovery errors appear in the editor.</p>
          </section>
        </div>}
        {section === "about" && <div key="about" className="space-y-5 animate-fade-in">
          <section className={card}><div className="flex items-center gap-3"><div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/30 text-[var(--accent-hover)]"><Monitor size={24} /></div><div><h2 className="text-lg font-bold text-[var(--text-primary)]">DeckForge</h2><p className="text-xs">Version {packageInfo.version} · Windows desktop controller</p></div></div>
            <p>Build and manage layouts for your deck with local profiles, macros, and media.</p>
          </section>
          <UpdatesPanel card={card} />
          <section className={card}><h2 className="text-sm font-semibold text-[var(--text-primary)]">Support and troubleshooting</h2>
            <p className="text-xs leading-relaxed">Frame deduplication reduces repeated image writes. Input polling and heartbeats still run; this does not guarantee freeze-free operation. Physical device, tray, sign-in, and installer validation are still in progress.</p>
            <div className="flex flex-wrap gap-2">{link("Device diagnostics", "devices")}<button type="button" className={action} onClick={onOpenGuide}>Quick-start guide<BookOpen size={14} /></button></div>
          </section>
        </div>}
      </div>
    </main>
  </div>;
};
