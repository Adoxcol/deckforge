import type { BackupHistoryEntry } from "../types/deckforge";
import React, { useState, useEffect } from "react";
import { Archive, Download, Upload } from "lucide-react";
import { deckforgeApi, isTauriRuntime } from "../bridge/tauriBridge";
import { pickJsonFile } from "../lib/shareFiles";
import { errorText } from "../lib/format";

export function BackupPanel({ onBackup, onRestore }: {
  onBackup: () => Promise<string>;
  onRestore: (contents: string, includeSettings: boolean) => Promise<number>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ text: string; name: string; count: number; complete: boolean } | null>(null);
  const desktop = isTauriRuntime();
  const [history, setHistory] = useState<BackupHistoryEntry[]>([]);
  const [includeSettings, setIncludeSettings] = useState(true);
  const refresh = async () => setHistory(await deckforgeApi.listBackupHistory());
  useEffect(() => { void refresh().catch(e => setError(errorText(e))); }, []);
  const preview = (picked: { name: string; text: string }) => {
    const file = JSON.parse(picked.text);
    if (file?.kind !== "deckforge.profiles-backup" || ![1, 2].includes(file.version) || !Array.isArray(file.profiles) || !file.profiles.length) {
      throw new Error("Choose a DeckForge backup (version 1 or 2). Profile share files use Import in the workspace.");
    }
    setIncludeSettings(true);
    setPending({ ...picked, count: file.profiles.length, complete: file.version === 2 });
  };
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError(""); setMessage("");
    try { await task(); } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); void refresh().catch(e => setError(errorText(e))); }
  };
  const choose = () => run(async () => {
    setPending(null);
    const picked = await pickJsonFile();
    if (!picked) return;
    preview(picked);
  });
  const button = "inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-sidebar)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[var(--border-strong)] disabled:hover:bg-[var(--bg-sidebar)] disabled:active:scale-100 cursor-pointer transition-all";
  return <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] df-card-surface p-5 space-y-3">
    <div className="flex items-center gap-2 text-[var(--text-primary)]"><Archive size={16} className="text-[var(--accent-text)]" /><h2 className="text-sm font-semibold">Complete backups &amp; history</h2></div>
    <p className="text-xs leading-relaxed">Back up profiles, macros, app-switch rules, Game Modes, OBS connection settings, startup preferences, custom page templates, and the entire media library with favorites and recents.</p>
    <p className="text-xs leading-relaxed">Includes unsaved profile edits. Restore adds and saves copies of profiles and macros, and can replace settings. A backup of your current setup is created first. Enabled app-switch and Game Mode automation resume when settings are restored.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={!desktop || busy || !!pending} onClick={() => run(async () => setMessage(`Backup saved to ${await onBackup()}`))}><Download size={14} />Create backup</button>
      <button type="button" className={button} disabled={!desktop || busy} onClick={choose}><Upload size={14} />Restore backup…</button>
    </div>
    {!desktop && <p className="text-xs text-[var(--text-muted)]">Open the desktop app to back up or restore its media library.</p>}
    {busy && <p role="status" className="text-xs">Processing backup…</p>}
    {pending && <div className="rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--bg-sidebar)] p-3.5 space-y-3 animate-pop-in">
      <p className="text-xs font-medium text-[var(--text-primary)] break-all">{pending.name} · {pending.count} profiles</p>
      <p className="text-xs text-[var(--text-secondary)]">Media will be checked before import. Imported actions and macros may contain local paths or commands; review them before use.</p>
      {pending.complete && <label className="flex gap-2 items-start text-xs"><input type="checkbox" checked={includeSettings} disabled={busy} onChange={e => setIncludeSettings(e.target.checked)} />Replace app-switch rules, Game Modes, OBS, startup preferences, templates, and media favorites with the backup’s settings (including enabled automation).</label>}
      <div className="flex gap-2">
        <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer df-cta transition-all" disabled={busy} onClick={() => run(async () => {
          const count = await onRestore(pending.text, pending.complete && includeSettings);
          setPending(null); setMessage(`Restored and saved ${count} profile copies and their macros. ${pending.complete && includeSettings ? "Settings restored." : "Imported app rules are disabled for review."} Apply a page in the workspace when ready.`);
        })}>Restore backup</button>
        <button type="button" className={button} disabled={busy} onClick={() => setPending(null)}>Cancel</button>
      </div>
    </div>}
    {history.length > 0 && <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
      <h3 className="text-xs font-semibold">Backup history</h3>
      <p className="text-xs text-[var(--text-muted)]">The last five snapshots, including the backup taken before a restore. Exported files remain in Documents / DeckForge Exports.</p>
      {history.map(entry => <div key={entry.id} className="flex justify-between items-center gap-3 text-xs">
        <span>{new Date(entry.createdAtMs).toLocaleString()} · {(entry.bytes / 1024 / 1024).toFixed(1)} MB</span>
        <button type="button" className={button} disabled={busy} onClick={() => run(async () => preview({ name: entry.id, text: await deckforgeApi.readBackupHistory(entry.id) }))}>Review restore</button>
      </div>)}
    </div>}
    {message && <p role="status" className="text-xs text-[var(--status-success)] break-all">{message}</p>}
    {error && <p role="alert" className="text-xs text-[var(--status-error)] break-all">{error}</p>}
    <p className="text-xs text-[var(--text-muted)]">Up to 64 MB of source media per backup. Files include your OBS password. Installed plugin programs, external sound/script files, and running timer progress are not bundled; reinstall or copy those separately.</p>
  </section>;
}
