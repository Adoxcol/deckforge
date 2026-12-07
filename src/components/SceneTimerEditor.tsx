import React, { useState } from "react";
import { deckforgeApi } from "../bridge/tauriBridge";
import { errorText } from "../lib/format";

const input = "w-full min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]";
const button = "rounded-md border border-[var(--border-strong)] px-2 py-1 text-xs hover:bg-[var(--accent-soft)] disabled:opacity-40";
type Scene = { name: string; apps: { exe: string; volume: number; muted: boolean }[] };
function readScene(value: string): Scene {
  try { const scene = JSON.parse(value); if (typeof scene.name === "string" && Array.isArray(scene.apps)) return scene; } catch { /* New binding. */ }
  return { name: "Meeting", apps: [] };
}
export function AudioSceneEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const scene = readScene(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = (next: Scene) => onChange(JSON.stringify(next));
  return <div className="space-y-2">
    <label className="block text-xs">Scene name<input className={input} value={scene.name} maxLength={80} onChange={e => save({ ...scene, name: e.target.value })} /></label>
    {scene.apps.map((app, index) => <div key={index} className="rounded-md border border-[var(--border-subtle)] p-2 space-y-2">
      <label className="block text-xs">App executable<input className={input} placeholder="spotify.exe" value={app.exe} onChange={e => save({ ...scene, apps: scene.apps.map((a, i) => i === index ? { ...a, exe: e.target.value } : a) })} /></label>
      <label className="flex items-center gap-2 text-xs">Volume {app.volume}%<input className="min-w-0 flex-1" type="range" min={0} max={100} value={app.volume} onChange={e => save({ ...scene, apps: scene.apps.map((a, i) => i === index ? { ...a, volume: Number(e.target.value) } : a) })} /></label>
      <div className="flex justify-between"><label className="text-xs flex gap-2 items-center"><input type="checkbox" checked={app.muted} onChange={e => save({ ...scene, apps: scene.apps.map((a, i) => i === index ? { ...a, muted: e.target.checked } : a) })} />Muted</label><button type="button" className={button} onClick={() => save({ ...scene, apps: scene.apps.filter((_, i) => i !== index) })}>Remove</button></div>
    </div>)}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={scene.apps.length >= 32 || busy} onClick={() => save({ ...scene, apps: [...scene.apps, { exe: "", volume: 50, muted: false }] })}>Add app</button>
      <button type="button" className={button} disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try {
          const apps = await deckforgeApi.audioApps();
          if (!apps.length) throw new Error("Play audio in an app, then capture again.");
          save({ ...scene, apps: apps.slice(0, 32).map(a => ({ exe: a.exe, volume: a.maxVolume, muted: a.muted })) });
        } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
      }}>{busy ? "Reading…" : "Capture current mix"}</button>
    </div>
    <p className="text-[11px] text-[var(--text-muted)]">Capture replaces this scene’s list. Mixed sessions use their highest volume and unmute unless all are muted. All apps must have an audio session before the scene can run.</p>
    {error && <p role="alert" className="text-xs text-[var(--status-error)]">{error}</p>}
  </div>;
}

export function TimerEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  let config = { id: "Focus", seconds: 1500, breakSeconds: 300 };
  try { config = { ...config, ...JSON.parse(value) }; } catch { /* New binding. */ }
  const save = (patch: Partial<typeof config>) => onChange(JSON.stringify({ ...config, ...patch }));
  return <div className="space-y-2">
    <label className="block text-xs">Timer name<input className={input} value={config.id} maxLength={80} onChange={e => save({ id: e.target.value })} /></label>
    <label className="block text-xs">Countdown / focus (seconds)<input type="number" className={input} min={1} max={86400} value={config.seconds} onChange={e => save({ seconds: Math.max(1, Math.min(86400, Math.round(Number(e.target.value)))) })} /></label>
    <label className="block text-xs">Break (seconds, 0 for countdown)<input type="number" className={input} min={0} max={86400} value={config.breakSeconds} onChange={e => save({ breakSeconds: Math.max(0, Math.min(86400, Math.round(Number(e.target.value)))) })} /></label>
    <div className="flex gap-2"><button type="button" className={button} onClick={() => save({ seconds: 300, breakSeconds: 0 })}>5 min</button><button type="button" className={button} onClick={() => save({ seconds: 1500, breakSeconds: 300 })}>25 / 5 Pomodoro</button></div>
    <p className="text-[11px] text-[var(--text-muted)]">Press to start, pause, or resume. At Done, press to start the break or next round. Hold resets unless you assign another hold action. Matching names share a timer; use the same durations. Timers reset when DeckForge exits.</p>
  </div>;
}
