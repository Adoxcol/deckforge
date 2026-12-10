import { encoderAudioLook } from "../lib/appAudio";
import React from "react";
import { TouchWidgetStudio } from "./TouchWidgetStudio";
import { TouchWidgetFace } from "./TouchWidgetFace";
import type { TouchZoneConfig } from "../types/deckforge";
import { LevelMeter, liveKeyLook } from "./LiveFace";
import { ScreenFace } from "./ScreenFace";
import { DeckIcon } from "./DeckIcon";
import { deckforgeApi } from "../bridge/tauriBridge";
import { ACTION_DRAG_TYPE, useCatalog, type KnobPart } from "./ActionDrawer";
import { PageApps } from "./AppRuleList";
import type { AutoSwitchRule } from "../types/deckforge";
import { ChevronDown, ChevronLeft, ChevronRight, Image as ImageIcon, LayoutTemplate, Plus } from "lucide-react";
import {
  DEFAULT_KNOB_LED_COLORS,
  type DeckFaceState,
  type DeviceDescriptor,
  type KeyConfig,
  type MediaPreview,
  type Profile,
  type ProfilePage,
  type ScreenMediaConfig,
  type ScreenTarget,
} from "../types/deckforge";

interface DeckStageProps {
  updateSelectedZone: (index: number, patch: Partial<TouchZoneConfig>) => void;
  activeDevice: DeviceDescriptor;
  activeKey: KeyConfig;
  activePage: ProfilePage;
  activeProfile: Profile;
  canvasZoom: number;
  clipFor: (cfg?: ScreenMediaConfig | null | undefined) => MediaPreview | null;
  face: DeckFaceState | null;
  handleAddPage: () => void;
  ingestFile: (file: File, target: ScreenTarget, index: number) => Promise<void>;
  livePressedKeyIdx: number | null;
  liveEncoderEvent?: { index: number; kind: "cw" | "ccw" | "push" } | null;
  liveTouchZoneIdx?: number | null;
  selectedPageIdx: number;
  setSelectedKeyIdx: React.Dispatch<React.SetStateAction<number>>;
  setSelectedPageIdx: React.Dispatch<React.SetStateAction<number>>;
  setSurface: React.Dispatch<React.SetStateAction<"key" | "zone" | "strip" | "encoder">>;
  setSurfaceIndex: React.Dispatch<React.SetStateAction<number>>;
  setTemplatesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  surface: "key" | "zone" | "strip" | "encoder";
  surfaceIndex: number;
  onDropAction: (target: "key" | "zone" | "encoder", index: number, actionId: string, part?: KnobPart) => void;
  onMoveKey: (from: number, to: number) => void;
  onMoveKeyToPage: (keyIndex: number, pageIndex: number) => void;
  autoSwitchRules: AutoSwitchRule[];
  saveRules: (rules: AutoSwitchRule[]) => void;
}

const KEY_DRAG_TYPE = "application/x-deckforge-key";

export const DeckStage = React.memo(function DeckStage({
  updateSelectedZone,
  activeDevice,
  activeKey,
  activePage,
  activeProfile,
  canvasZoom,
  clipFor,
  face,
  handleAddPage,
  ingestFile,
  livePressedKeyIdx,
  liveEncoderEvent,
  liveTouchZoneIdx,
  selectedPageIdx,
  setSelectedKeyIdx,
  setSelectedPageIdx,
  setSurface,
  setSurfaceIndex,
  setTemplatesOpen,
  surface,
  surfaceIndex,
  onDropAction,
  onMoveKey,
  onMoveKeyToPage,
  autoSwitchRules,
  saveRules,
}: DeckStageProps) {
  const [dropTarget, setDropTarget] = React.useState<number | null>(null);
  const [dropZone, setDropZone] = React.useState<string | null>(null);
  const [dropPart, setDropPart] = React.useState<KnobPart | null>(null);
  const [draggingKey, setDraggingKey] = React.useState<number | null>(null);
  const [dropPage, setDropPage] = React.useState<number | null>(null);
  const catalog = useCatalog();
  if (surface === "zone" && activeDevice.touchStrip) return <TouchWidgetStudio
    page={activePage} device={activeDevice} selected={surfaceIndex} face={face}
    onSelect={setSurfaceIndex} onChange={updateSelectedZone} clipFor={clipFor}
    onBack={() => setSurface("key")} onStrip={() => setSurface("strip")} />;
  return (
    <div
      className="min-h-0 flex-1 flex flex-col items-center px-5 lg:px-8 py-4 overflow-auto df-dot-grid"
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("button, a, input, select, textarea, [role=button]")) return;
        catalog?.hide();
      }}
    >
      <div className="my-auto mx-auto w-full flex flex-col items-center gap-3.5">
      <div
        style={{
          transform: `scale(${canvasZoom / 100})`,
          marginBlock: `${(canvasZoom - 100) * 1.8}px`,
        }}
        className="shrink-0 origin-center bg-gradient-to-b from-[var(--bg-elevated)]/95 to-[var(--bg-panel)] border border-[var(--border-strong)]/85 rounded-2xl p-5 ring-1 ring-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_rgba(0,0,0,0.6)] transition-[transform,margin] duration-150 max-w-[650px] w-full flex flex-col gap-3.5"
      >
        {/* Dynamic Key Grid matching real hardware rows x cols */}
        <div
          className="grid gap-3 p-2.5 rounded-xl bg-[var(--bg-app)]/55 border border-black/45 shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)]"
          style={{
            gridTemplateColumns: `repeat(${activeDevice.keys.cols}, minmax(0, 1fr))`,
          }}
        >
          {activePage.keys.slice(0, activeDevice.keys.count).map((k) => {
            const isSelected = surface === "key" && k.index === activeKey.index;
            const isLivePressed = livePressedKeyIdx === k.index;
            const clip = clipFor(k.media);
            const baseLook = liveKeyLook(k.actionId, k.title, k.iconName, k.media ? null : face, k.actionParam);
            const lit = Boolean(
              k.latch &&
              face?.latchedKeys?.includes(k.index) &&
              face.latchedProfileId === activeProfile.id &&
              face.latchedPageId === activePage.id,
            );
            const look = lit ? { ...baseLook, title: `ON ${baseLook.title}`, icon: "Check" } : baseLook;
            return (
              <button
                key={k.index}
                type="button"
                aria-pressed={isSelected}
                aria-label={`Key ${k.index + 1}: ${look.title || "Empty"}${k.doublePress ? ", double-press" : ""}${k.hold ? ", hold" : ""}`}
                onClick={() => {
                  setSurface("key");
                  setSurfaceIndex(k.index);
                  setSelectedKeyIdx(k.index);
                }}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(KEY_DRAG_TYPE, String(k.index));
                  event.dataTransfer.effectAllowed = "move";
                  setDraggingKey(k.index);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (dropTarget !== k.index) setDropTarget(k.index);
                }}
                onDragLeave={() => setDropTarget((t) => (t === k.index ? null : t))}
                onDragEnd={() => {
                  setDropTarget(null);
                  setDraggingKey(null);
                  setDropPage(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropTarget(null);
                  const actionId = event.dataTransfer.getData(ACTION_DRAG_TYPE);
                  const fromKey = event.dataTransfer.getData(KEY_DRAG_TYPE);
                  const file = event.dataTransfer.files?.[0];
                  if (actionId) onDropAction("key", k.index, actionId);
                  else if (fromKey !== "") onMoveKey(Number(fromKey), k.index);
                  else if (file) void ingestFile(file, "key", k.index);
                  setSurface("key");
                  setSurfaceIndex(k.index);
                  setSelectedKeyIdx(k.index);
                }}
                style={{
                  borderRadius: `${k.cornerRadius}px`,
                  background:
                    clip
                      ? "#0B0D14"
                      : k.backgroundStyle === "Gradient"
                      ? `radial-gradient(circle at 50% 28%, ${k.accentColor}44, ${k.bgColor})`
                      : k.bgColor,
                }}
                className={`aspect-[1/0.9] border p-2 flex flex-col items-center justify-center gap-1.5 relative overflow-hidden cursor-pointer active:cursor-grabbing active:scale-[0.97] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_6px_rgba(0,0,0,0.35)] transition-[box-shadow,border-color,filter,transform] duration-150 group ${
                  dropTarget === k.index
                    ? "border-[var(--accent-hover)] ring-2 ring-[var(--accent-hover)] ring-offset-2 ring-offset-[#101218] scale-[1.03]"
                    : isLivePressed
                    ? "border-[var(--status-success)] ring-2 ring-[var(--status-success)] ring-offset-2 ring-offset-[#101218] scale-95"
                    : isSelected
                    ? "border-[var(--accent-primary)]/75 ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[#101218] shadow-[0_0_18px_rgba(124,131,247,0.24)]"
                    : lit
                    ? "border-[var(--status-success)]/70 ring-2 ring-[var(--status-success)]/85 ring-offset-2 ring-offset-[#101218]"
                    : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_14px_rgba(0,0,0,0.45)]"
                }`}
              >
                {(k.doublePress || k.hold) && (
                  <span
                    aria-hidden
                    title={[k.doublePress && "Double-press set", k.hold && "Hold set"].filter(Boolean).join(" · ")}
                    className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 px-1 py-0.5 rounded-full bg-black/55 backdrop-blur-[2px] border border-white/10"
                  >
                    {k.doublePress && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-text)]" />}
                    {k.hold && <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]" />}
                  </span>
                )}
                <span
                  aria-hidden
                  className={`pointer-events-none absolute top-1.5 left-1.5 z-10 px-1 py-px rounded text-[9px] font-mono tabular-nums leading-none transition-opacity duration-150 ${
                    isSelected
                      ? "opacity-90 bg-[var(--accent-primary)] text-white"
                      : "opacity-0 group-hover:opacity-85 group-focus-visible:opacity-85 bg-black/55 text-[var(--text-secondary)]"
                  }`}
                >
                  {k.index + 1}
                </span>
                {clip ? (
                  <ScreenFace
                    clip={clip}
                    config={k.media}
                    iconName={look.icon}
                    accent={k.accentColor}
                    title={look.title}
                    showTitle={k.showTitle}
                    titleSize={k.titleSize}
                    className="absolute inset-0"
                  />
                ) : k.actionId === "media.now_playing" && face?.mediaArtDataUrl ? (
                  <div className="absolute inset-0">
                    <img src={face.mediaArtDataUrl} alt="" className="w-full h-full object-cover" draggable={false} />
                    {k.showTitle && (
                      <span
                        className={`absolute inset-x-0 bottom-0 px-1.5 py-0.5 truncate text-center font-semibold text-white bg-black/65 backdrop-blur-[1px] ${
                          k.titleSize === "Small"
                            ? "text-[9.5px]"
                            : k.titleSize === "Large"
                            ? "text-[12px]"
                            : "text-[10.5px]"
                        }`}
                      >
                        {look.title}
                      </span>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-150 group-hover:scale-105 ${
                        k.actionId === "none" ? "opacity-70 group-hover:opacity-100 border border-dashed border-white/15 group-hover:border-[var(--accent-primary)]/45 bg-white/[0.03]" : ""
                      }`}
                      style={
                        k.actionId === "none"
                          ? undefined
                          : {
                              backgroundColor: `${k.accentColor}22`,
                              border: `1px solid ${k.accentColor}55`,
                            }
                      }
                    >
                      <DeckIcon name={look.icon} size={18} color={k.actionId === "none" ? "var(--text-muted)" : k.accentColor} />
                    </div>
                    {k.showTitle && (
                      <span
                        className={`truncate max-w-full leading-tight ${
                          k.actionId === "none" ? "font-medium text-[var(--text-muted)]" : "font-semibold text-[var(--text-primary)]"
                        } ${
                          k.titleSize === "Small"
                            ? "text-[10px]"
                            : k.titleSize === "Large"
                            ? "text-[13px]"
                            : "text-[11.5px]"
                        }`}
                      >
                        {look.title}
                      </span>
                    )}
                    {look.level != null && (
                      <LevelMeter percent={look.level} accent={k.accentColor} muted={look.muted} />
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Secondary Touch Strip (if supported by device, e.g., Ajazz AKP05E Pro) */}
        {activeDevice.touchStrip && (
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              aria-pressed={surface === "strip"}
              onClick={() => setSurface("strip")}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void ingestFile(file, "strip", 0);
              }}
              className={`h-7 px-3 rounded-md border text-[10.5px] font-semibold flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition-all ${
                surface === "strip"
                  ? "border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--text-primary)] shadow-[0_0_0_1px_rgba(124,131,247,0.2)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <ImageIcon size={12} className="shrink-0 opacity-80" />
                <span>
                  Whole touch strip
                  {activePage.stripMedia
                    ? " · custom image"
                    : (activePage.stripMode || (activePage.stripNowPlaying ? "now_playing" : "")) === "queue"
                    ? " · Up Next queue"
                    : (activePage.stripMode || (activePage.stripNowPlaying ? "now_playing" : "")) === "now_playing"
                    ? " · Now Playing"
                    : ""}
                </span>
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">{activeDevice.touchStrip.pixelWidth}×{activeDevice.touchStrip.pixelHeight}</span>
            </button>
            {(() => {
              const effectiveMode = activePage.stripMode || (activePage.stripNowPlaying ? "now_playing" : "");
              const hasMedia = face != null && (face.mediaPlaying != null || Boolean(face.mediaArtDataUrl) || (face.mediaQueue?.length ?? 0) > 0);
              const showLiveStrip = !activePage.stripMedia && effectiveMode !== "" && hasMedia;
              const artFitClass = activePage.stripArtFit === "contain" ? "object-contain" : "object-fill";
              const fmtTime = (sec?: number | null) => {
                if (sec == null) return "";
                const m = Math.floor(sec / 60);
                const s = sec % 60;
                return `${m}:${String(s).padStart(2, "0")}`;
              };
              const pct =
                face?.mediaPositionSec != null && face?.mediaDurationSec
                  ? Math.max(0, Math.min(100, (face.mediaPositionSec / face.mediaDurationSec) * 100))
                  : null;
              return (
            <div
              className="relative grid gap-2 bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-xl p-2 overflow-hidden"
              style={{ gridTemplateColumns: `repeat(${activeDevice.touchStrip.zones}, minmax(0, 1fr))` }}
            >
              {showLiveStrip && effectiveMode === "now_playing" && (
                <div
                  className="pointer-events-none absolute inset-0 z-10 grid gap-2 p-2 bg-[#0d1018]"
                  style={{ gridTemplateColumns: `repeat(${activeDevice.touchStrip.zones}, minmax(0, 1fr))` }}
                >
                  <div className="relative rounded-lg overflow-hidden bg-[#141924] border border-white/10">
                    {face?.mediaArtDataUrl ? (
                      <img src={face.mediaArtDataUrl} alt="" className={`w-full h-full ${artFitClass}`} draggable={false} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] font-semibold text-[#35C98B]">
                        {face?.mediaPlaying ? "NOW PLAYING" : "PAUSED"}
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg bg-gradient-to-b from-[#1d2436] to-[#141924] border border-white/10 px-2 py-1.5 flex flex-col justify-center items-center text-center min-w-0">
                    <span className={`text-[9px] font-bold tracking-wider uppercase ${face?.mediaPlaying ? "text-[#35C98B]" : "text-[#F4B860]"}`}>
                      {face?.mediaPlaying ? "Now Playing" : "Paused"}
                    </span>
                    <span className="text-[11.5px] font-semibold text-white truncate max-w-full mt-0.5">
                      {face?.mediaTitle || "Playing"}
                    </span>
                    {face?.mediaArtist && (
                      <span className="text-[10px] text-[var(--text-secondary)] truncate max-w-full">
                        {face.mediaArtist}
                      </span>
                    )}
                  </div>
                  <div className="rounded-lg bg-gradient-to-b from-[#1d2436] to-[#141924] border border-white/10 px-2.5 py-1.5 flex flex-col justify-center items-center gap-1 min-w-0">
                    <span className="text-[9.5px] text-[var(--text-secondary)] truncate max-w-full">
                      {face?.mediaAlbum || face?.mediaSource || "Playback"}
                    </span>
                    {pct != null ? (
                      <>
                        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-[#35C98B]" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-[9.5px] font-mono tabular-nums text-white/85">
                          {fmtTime(face?.mediaPositionSec)} / {fmtTime(face?.mediaDurationSec)}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#35C98B] truncate max-w-full">
                        {face?.mediaSource || "Media"}
                      </span>
                    )}
                  </div>
                  <div className="rounded-lg bg-gradient-to-b from-[#1d2436] to-[#141924] border border-white/10 px-2 py-1.5 flex items-center gap-2 min-w-0">
                    {face?.mediaQueue?.[0] ? (
                      <>
                        {face.mediaQueue[0].artDataUrl && (
                          <img src={face.mediaQueue[0].artDataUrl} alt="" className="w-8 h-8 rounded object-fill shrink-0 border border-white/10" draggable={false} />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[8.5px] font-bold tracking-wider uppercase text-[#35C98B]">Up Next</div>
                          <div className="text-[10.5px] font-semibold text-white truncate">{face.mediaQueue[0].title}</div>
                          {face.mediaQueue[0].artist && (
                            <div className="text-[9.5px] text-[var(--text-secondary)] truncate">{face.mediaQueue[0].artist}</div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="w-full text-center">
                        <div className="text-[8.5px] font-bold tracking-wider uppercase text-[var(--text-muted)]">Player</div>
                        <div className="text-[11px] font-semibold text-[#35C98B] truncate">{face?.mediaSource || "Media"}</div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {showLiveStrip && effectiveMode === "queue" && (
                <div
                  className="pointer-events-none absolute inset-0 z-10 grid gap-2 p-2 bg-[#0d1018]"
                  style={{ gridTemplateColumns: `repeat(${activeDevice.touchStrip.zones}, minmax(0, 1fr))` }}
                >
                  <div className="relative rounded-lg overflow-hidden bg-[#141924] border border-white/10">
                    {face?.mediaArtDataUrl && (
                      <img src={face.mediaArtDataUrl} alt="" className={`w-full h-full ${artFitClass}`} draggable={false} />
                    )}
                    <div className="absolute inset-x-0 top-0 px-1.5 py-0.5 bg-black/65 text-[8.5px] font-bold tracking-wider uppercase text-[#35C98B] text-center">
                      {face?.mediaPlaying ? "Now Playing" : "Paused"}
                    </div>
                    <div className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/75 text-[10px] font-semibold text-white truncate text-center">
                      {face?.mediaTitle || "Playing"}
                    </div>
                    {pct != null && (
                      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/15">
                        <div className="h-full bg-[#35C98B]" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  {[0, 1, 2].map((qIdx) => {
                    const item = face?.mediaQueue?.[qIdx];
                    return (
                      <div key={qIdx} className="rounded-lg bg-gradient-to-b from-[#1d2436] to-[#141924] border border-white/10 px-2 py-1.5 flex items-center gap-2 min-w-0">
                        {item ? (
                          <>
                            {item.artDataUrl && (
                              <img src={item.artDataUrl} alt="" className="w-8 h-8 rounded object-fill shrink-0 border border-white/10" draggable={false} />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-[8.5px] font-bold tracking-wider uppercase text-[#35C98B]">
                                {qIdx === 0 ? "Up Next" : `Next #${qIdx + 1}`}
                              </div>
                              <div className="text-[10.5px] font-semibold text-white truncate">{item.title}</div>
                              {item.artist && (
                                <div className="text-[9.5px] text-[var(--text-secondary)] truncate">{item.artist}</div>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="w-full text-center">
                            <div className="text-[8.5px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                              {qIdx === 0 ? "Up Next" : `Next #${qIdx + 1}`}
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)] truncate">
                              {qIdx === 0 ? "Connect Spotify" : "—"}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {activePage.touchZones.slice(0, activeDevice.touchStrip.zones).map((tz) => {
                const zoneClip = clipFor(tz.media);
                const zoneSelected = surface === "zone" && surfaceIndex === tz.index;
                const selectZone = () => {
                  setSurface("zone");
                  setSurfaceIndex(tz.index);
                };
                return (
                  <div
                    key={tz.index}
                    role="button"
                    tabIndex={0}
                    aria-pressed={zoneSelected}
                    aria-label={`Touch zone ${tz.index + 1}: ${tz.label}`}
                    onClick={selectZone}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        selectZone();
                      }
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (dropZone !== `zone-${tz.index}`) setDropZone(`zone-${tz.index}`);
                    }}
                    onDragLeave={() => setDropZone(null)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDropZone(null);
                      const actionId = event.dataTransfer.getData(ACTION_DRAG_TYPE);
                      const file = event.dataTransfer.files?.[0];
                      if (actionId) onDropAction("zone", tz.index, actionId);
                      else if (file) void ingestFile(file, "zone", tz.index);
                      setSurface("zone");
                      setSurfaceIndex(tz.index);
                    }}
                    className={`group relative min-h-14 overflow-hidden px-2.5 py-1.5 rounded-lg bg-[var(--bg-panel)] border cursor-pointer active:scale-[0.985] flex items-center justify-between shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-150 ${
                      dropZone === `zone-${tz.index}`
                        ? "border-[var(--accent-hover)] ring-2 ring-[var(--accent-hover)]/45 bg-[var(--bg-elevated)] scale-[1.01]"
                        : liveTouchZoneIdx === tz.index
                        ? "border-[var(--status-success)] ring-2 ring-[var(--status-success)]/50 scale-[0.98]"
                        : zoneSelected
                        ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/45 shadow-[0_0_14px_rgba(124,131,247,0.18)]"
                        : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/60 hover:-translate-y-[0.5px]"
                    }`}
                  >
                    {zoneClip ? (
                      <ScreenFace
                        clip={zoneClip}
                        config={tz.media}
                        iconName="Image"
                        accent={tz.accentColor}
                        title={tz.label}
                        showTitle
                        className="absolute inset-0"
                      />
                    ) : (
                      <TouchWidgetFace zone={tz} face={face} />
                    )}
                  </div>
                );
              })}
            </div>
              );
            })()}
          </div>
        )}

        {/* Physical Rotary Encoders (if supported by device, e.g., Ajazz AKP05E Pro / MiraBox N3) */}
        {activeDevice.encoders && (
          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${activeDevice.encoders.count}, minmax(0, 1fr))`,
            }}
          >
            {activePage.encoders.slice(0, activeDevice.encoders.count).map((enc) => {
              const knobValue = encoderAudioLook(enc, face);
              const reactiveColor = (() => {
                if (!enc.ledReactive || !face) return null;
                const actions = [enc.pushAction, enc.cwAction, enc.ccwAction];
                if (actions.includes("audio.mute_mic") && face.micMuted) return "#F16B79";
                if (actions.some((a) => a === "audio.volume_mute" || a === "audio.volume_up" || a === "audio.volume_down") && face.speakerMuted) return "#F16B79";
                if (knobValue.muted) return "#F16B79";
                if (actions.includes("sys.game_mode") && face.gameMode) return "#35C98B";
                if (actions.some((a) => a === "media.play_pause" || a === "media.next" || a === "media.prev") && face.mediaPlaying) return "#35C98B";
                return null;
              })();
              const ledColor = (
                reactiveColor ||
                enc.ledColor ||
                DEFAULT_KNOB_LED_COLORS[enc.index] ||
                "#35C98B"
              ).toUpperCase();
              const ledOff = ledColor === "#000000";
              const isEncSelected = surface === "encoder" && surfaceIndex === enc.index;
              const selectEncoder = () => {
                setSurface("encoder");
                setSurfaceIndex(enc.index);
              };
              return (
              <div
                key={enc.index}
                role="button"
                tabIndex={0}
                aria-pressed={isEncSelected}
                aria-label={`Knob ${enc.index + 1}: ${enc.label}`}
                onClick={selectEncoder}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectEncoder();
                  }
                }}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes(ACTION_DRAG_TYPE)) return;
                  event.preventDefault();
                  if (dropZone !== `enc-${enc.index}`) setDropZone(`enc-${enc.index}`);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropZone(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropZone(null);
                  const actionId = event.dataTransfer.getData(ACTION_DRAG_TYPE);
                  if (!actionId) return;
                  onDropAction("encoder", enc.index, actionId, "push");
                  setSurface("encoder");
                  setSurfaceIndex(enc.index);
                }}
                className={`group relative px-2.5 py-2 rounded-xl bg-[var(--bg-input)] border flex items-center gap-2.5 cursor-pointer active:scale-[0.985] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-150 ${
                  dropZone === `enc-${enc.index}`
                    ? "border-[var(--accent-hover)] ring-2 ring-[var(--accent-hover)]/45 bg-[var(--bg-elevated)]"
                    : liveEncoderEvent?.index === enc.index
                    ? `border-[var(--status-success)] ring-2 ring-[var(--status-success)]/50 ${liveEncoderEvent.kind === "push" ? "scale-[0.97]" : ""}`
                    : isEncSelected
                    ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/45 shadow-[0_0_14px_rgba(124,131,247,0.18)]"
                    : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/60 hover:-translate-y-[0.5px]"
                }`}
              >
                {liveEncoderEvent?.index === enc.index && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1.5 text-[10px] font-bold text-[var(--status-success)]"
                  >
                    {liveEncoderEvent.kind === "cw" ? "↻" : liveEncoderEvent.kind === "ccw" ? "↺" : "●"}
                  </span>
                )}
                {dropZone === `enc-${enc.index}` && (
                  <div className="absolute inset-0 z-10 grid grid-cols-3 gap-px rounded-xl overflow-hidden bg-[var(--border-subtle)] backdrop-blur-[2px] animate-fade-in">
                    {(
                      [
                        ["ccw", "↺ Left"],
                        ["push", "● Press"],
                        ["cw", "↻ Right"],
                      ] as Array<[KnobPart, string]>
                    ).map(([part, label]) => (
                      <div
                        key={part}
                        onDragOver={(event) => {
                          event.preventDefault();
                          if (dropPart !== part) setDropPart(part);
                        }}
                        onDragLeave={() => setDropPart((p) => (p === part ? null : p))}
                        onDrop={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setDropZone(null);
                          setDropPart(null);
                          const actionId = event.dataTransfer.getData(ACTION_DRAG_TYPE);
                          if (!actionId) return;
                          onDropAction("encoder", enc.index, actionId, part);
                          setSurface("encoder");
                          setSurfaceIndex(enc.index);
                        }}
                        className={`flex items-center justify-center text-[10.5px] font-semibold transition-colors ${
                          dropPart === part ? "bg-[var(--accent-primary)] text-white" : "bg-[var(--bg-elevated)]/95 text-[var(--text-secondary)]"
                        }`}
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                )}
                <div
                  style={
                    ledOff
                      ? { borderColor: "var(--border-subtle)" }
                      : {
                          borderColor: ledColor,
                          boxShadow: `0 0 10px ${ledColor}66, inset 0 0 4px ${ledColor}44`,
                        }
                  }
                  className="relative w-7 h-7 rounded-full bg-gradient-to-b from-[#2A2D36] to-[#16181E] border-2 shrink-0 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)] transition-[border-color,box-shadow,filter] duration-150 group-hover:brightness-110"
                >
                  <span
                    aria-hidden
                    className="absolute top-0.5 left-1/2 -translate-x-1/2 w-[2px] h-1.5 rounded-full bg-white/40"
                  />
                  <span
                    style={{ backgroundColor: ledOff ? "var(--text-muted)" : ledColor }}
                    className="w-1.5 h-1.5 rounded-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                      {enc.label}
                    </span>
                    {liveEncoderEvent?.index !== enc.index && (
                      <span
                        aria-hidden
                        className={`text-[9.5px] font-mono tabular-nums shrink-0 transition-opacity ${
                          isEncSelected ? "text-[var(--accent-text)] opacity-100" : "text-[var(--text-muted)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                        }`}
                      >
                        #{enc.index + 1}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono text-[var(--text-secondary)] truncate">
                    {knobValue.title}
                  </div>
                  {knobValue.level != null && (
                    <LevelMeter percent={knobValue.level} accent={ledOff ? "#35C98B" : ledColor} muted={knobValue.muted} />
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-3 py-1 rounded-full bg-[var(--bg-panel)]/70 border border-[var(--border-subtle)]/80 text-[11px] tabular-nums text-[var(--text-muted)] text-center">
        {activeDevice.keys.count} LCD screens · {activeDevice.keys.pixelWidth}×{activeDevice.keys.pixelHeight}px
        {activeDevice.keys.rotation ? ` · ${activeDevice.keys.rotation}°` : ""}
        {activeDevice.touchStrip
          ? ` · strip ${activeDevice.touchStrip.pixelWidth}×${activeDevice.touchStrip.pixelHeight}`
          : ""}
        {" · Drop a GIF onto any screen"}
      </div>

      {/* Page Switcher Bar below the Deck Bezel. While a key is dragged, it offers the other pages as drop targets. */}
      {draggingKey !== null && activeProfile.pages.length > 1 ? (
        <div className="flex items-center gap-1.5 flex-wrap justify-center min-h-8 animate-fade-in">
          <span className="text-[12px] text-[var(--text-muted)]">Move to</span>
          {activeProfile.pages.map((pg, idx) =>
            idx === selectedPageIdx ? null : (
              <div
                key={pg.id}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (dropPage !== idx) setDropPage(idx);
                }}
                onDragLeave={() => setDropPage((p) => (p === idx ? null : p))}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = Number(event.dataTransfer.getData(KEY_DRAG_TYPE));
                  setDraggingKey(null);
                  setDropPage(null);
                  if (!Number.isNaN(from)) onMoveKeyToPage(from, idx);
                }}
                className={`h-8 px-3 rounded-[var(--radius-sm)] border border-dashed flex items-center text-[12px] transition-all ${
                  dropPage === idx
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)] scale-[1.03]"
                    : "border-[var(--border-strong)] text-[var(--text-secondary)]"
                }`}
              >
                {pg.name}
              </div>
            )
          )}
        </div>
      ) : (
      <div className="flex items-center flex-wrap justify-center gap-1.5">
        <div className="flex items-center bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20 rounded-[var(--radius-sm)] h-8 px-1 transition-all">
          <button
            type="button"
            disabled={selectedPageIdx === 0}
            title="Previous page (Page Up)"
            aria-label="Previous page"
            onClick={() => {
              deckforgeApi.holdAutoSwitch().catch(() => {});
              setSelectedPageIdx((p) => Math.max(0, p - 1));
            }}
            className="px-1.5 h-6 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.94] disabled:opacity-35 disabled:hover:bg-transparent disabled:active:scale-100 disabled:cursor-default cursor-pointer transition-all"
          >
            <ChevronLeft size={13} />
          </button>
          <div className="relative flex items-center">
            <select
              aria-label="Current page"
              value={selectedPageIdx}
              onChange={(e) => {
                deckforgeApi.holdAutoSwitch().catch(() => {});
                setSelectedPageIdx(Number(e.target.value));
              }}
              className="appearance-none bg-transparent hover:bg-[var(--bg-elevated)]/60 rounded text-xs font-medium text-[var(--text-primary)] h-6 pl-2.5 pr-6 outline-none focus-ring-none cursor-pointer transition-colors"
            >
              {activeProfile.pages.map((pg, idx) => (
                <option key={pg.id} value={idx} className="bg-[var(--bg-panel)]">
                  {pg.name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} aria-hidden className="pointer-events-none absolute right-1.5 text-[var(--text-muted)]" />
          </div>
          {activeProfile.pages.length > 1 && (
            <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)] pr-1.5 select-none" aria-hidden>
              {selectedPageIdx + 1}/{activeProfile.pages.length}
            </span>
          )}
          <button
            type="button"
            disabled={selectedPageIdx >= activeProfile.pages.length - 1}
            title="Next page (Page Down)"
            aria-label="Next page"
            onClick={() => {
              deckforgeApi.holdAutoSwitch().catch(() => {});
              setSelectedPageIdx((p) => Math.min(activeProfile.pages.length - 1, p + 1));
            }}
            className="px-1.5 h-6 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.94] disabled:opacity-35 disabled:hover:bg-transparent disabled:active:scale-100 disabled:cursor-default cursor-pointer transition-all"
          >
            <ChevronRight size={13} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleAddPage}
          title="Add a page"
          aria-label="Add a page"
          className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.96] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-all"
        >
          <Plus size={13} />
        </button>
        <button
          type="button"
          onClick={() => setTemplatesOpen(true)}
          title="Page templates"
          aria-label="Page templates"
          className="h-8 px-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-all"
        >
          <LayoutTemplate size={13} /> Templates
        </button>
        <PageApps rules={autoSwitchRules} profile={activeProfile} pageIndex={selectedPageIdx} saveRules={saveRules} />
      </div>
      )}
      </div>
    </div>
  );
});
