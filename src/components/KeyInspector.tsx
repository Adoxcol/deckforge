import React from "react";
import { TouchWidgetInspector } from "./TouchWidgetInspector";
import { independentTouchPatch } from "../lib/touchWidgets";
import { MediaLibrary } from "./MediaLibrary";
import { ScreenFace } from "./ScreenFace";
import { AVAILABLE_ICON_NAMES, DeckIcon } from "./DeckIcon";
import { BrandIconPicker } from "./BrandIconPicker";
import { LevelMeter, liveKeyLook } from "./LiveFace";
import { MediaConfigurator } from "./MediaConfigurator";
import { ActionBinding, ObsConnection, actionNeedsParam, splitStoredBinding } from "./ActionBinding";
import { useCatalog } from "./ActionDrawer";
import { ActionTemplate } from "../data/actionCatalog";
import { ToggleSwitch } from "./ToggleSwitch";
import { Check, ClipboardPaste, Copy, Play, Search, Star, Trash2, X } from "lucide-react";
import {
  DEFAULT_KNOB_LED_COLORS,
  type DeckFaceState,
  type DeviceDescriptor,
  type EncoderConfig,
  type HotkeyCapture,
  type KeyConfig,
  type KnobLedEffect,
  type MacroSequence,
  type MediaPreview,
  type ObsSettings,
  type ScreenMediaConfig,
  type ScreenTarget,
  type StripArtFit,
  type StripMode,
  type TouchZoneConfig,
} from "../types/deckforge";

const KNOB_LED_PRESETS = [
  "#35C98B",
  "#56B9F2",
  "#8B5CF6",
  "#F4B860",
  "#F16B79",
  "#EC4899",
  "#00E5FF",
  "#FFFFFF",
] as const;

const KNOB_LED_PALETTES: ReadonlyArray<{ name: string; colors: readonly [string, string, string, string] }> = [
  { name: "Studio", colors: ["#35C98B", "#56B9F2", "#8B5CF6", "#F4B860"] },
  { name: "Cyber", colors: ["#00E5FF", "#EC4899", "#8B5CF6", "#00E5FF"] },
  { name: "Warm", colors: ["#F4B860", "#F16B79", "#FF8A3D", "#FFD166"] },
  { name: "Stealth", colors: ["#1E293B", "#334155", "#334155", "#1E293B"] },
];

interface KeyInspectorProps {
  mediaLibrary: Record<string, MediaPreview>;
  onMediaStored: (clip: MediaPreview) => void;
  activeDevice: DeviceDescriptor;
  activeEncoder: EncoderConfig | null;
  activeKey: KeyConfig;
  activeZone: TouchZoneConfig | null;
  allActionTemplates: ActionTemplate[];
  assignMedia: (target: ScreenTarget, index: number, cfg: ScreenMediaConfig | null) => void;
  clipFor: (cfg?: ScreenMediaConfig | null | undefined) => MediaPreview | null;
  clipboardKey: KeyConfig | null;
  currentMedia: () => ScreenMediaConfig | null;
  face: DeckFaceState | null;
  fileRef: React.RefObject<HTMLInputElement | null>;
  handleClearSelectedKey: () => void;
  handleTestSelectedAction: () => Promise<void>;
  hotkeyTarget: HotkeyCapture | null;
  ingestFile: (file: File, target: ScreenTarget, index: number) => Promise<void>;
  inspectorTab: "Action" | "Appearance" | "Behavior";
  macros: MacroSequence[];
  obsSettings: ObsSettings;
  paramOptionsFor: (actionId: string) => { value: string; label: string; }[] | undefined;
  patchCurrentMedia: (patch: Partial<ScreenMediaConfig>) => void;
  saveObs: (settings: ObsSettings) => void;
  setActionCategoryFilter: React.Dispatch<React.SetStateAction<string>>;
  setClipboardKey: React.Dispatch<React.SetStateAction<KeyConfig | null>>;
  setCustomActions: React.Dispatch<React.SetStateAction<ActionTemplate[]>>;
  setHotkeyTarget: React.Dispatch<React.SetStateAction<HotkeyCapture | null>>;
  setInspectorTab: React.Dispatch<React.SetStateAction<"Action" | "Appearance" | "Behavior">>;
  surface: "key" | "zone" | "strip" | "encoder";
  surfaceIndex: number;
  triggerToast: (text: string, kind?: "success" | "info" | "warning") => void;
  updateSelectedEncoder: (index: number, patch: Partial<EncoderConfig>) => void;
  onKnobLedChange: (knobIndex: number | "all", colorHex: string) => void;
  onResetKnobLeds: () => void;
  profileColorStrip?: string;
  onApplyKnobLedPalette: (colors: readonly string[], label: string) => void;
  onApplyKnobLedsToAllPages: () => void;
  knobLedEffect?: KnobLedEffect;
  onKnobLedEffectChange: (effect: KnobLedEffect) => void;
  stripMode?: StripMode;
  stripArtFit?: StripArtFit;
  onStripModeChange?: (mode: StripMode) => void;
  onStripArtFitChange?: (fit: StripArtFit) => void;
  updateSelectedKey: (patch: Partial<KeyConfig>) => void;
  updateSelectedZone: (index: number, patch: Partial<TouchZoneConfig>) => void;
  useSampleAnimation: (target: ScreenTarget, index: number) => Promise<void>;
}

export const KeyInspector: React.FC<KeyInspectorProps> = ({
  mediaLibrary,
  onMediaStored,
  activeDevice,
  activeEncoder,
  activeKey,
  activeZone,
  allActionTemplates,
  assignMedia,
  clipFor,
  clipboardKey,
  currentMedia,
  face,
  fileRef,
  handleClearSelectedKey,
  handleTestSelectedAction,
  hotkeyTarget,
  ingestFile,
  inspectorTab,
  macros,
  obsSettings,
  paramOptionsFor,
  patchCurrentMedia,
  saveObs,
  setActionCategoryFilter,
  setClipboardKey,
  setCustomActions,
  setHotkeyTarget,
  setInspectorTab,
  surface,
  surfaceIndex,
  triggerToast,
  updateSelectedEncoder,
  onKnobLedChange,
  onResetKnobLeds,
  profileColorStrip,
  onApplyKnobLedPalette,
  onApplyKnobLedsToAllPages,
  knobLedEffect = "static",
  onKnobLedEffectChange,
  stripMode = "",
  stripArtFit = "stretch",
  onStripModeChange,
  onStripArtFitChange,
  updateSelectedKey,
  updateSelectedZone,
  useSampleAnimation,
}) => {
  const [library, setLibrary] = React.useState<{ use: (clip: MediaPreview) => void } | null>(null);
  const [previewDrop, setPreviewDrop] = React.useState(false);
  const [iconQuery, setIconQuery] = React.useState("");
  const filteredIcons = React.useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return q ? AVAILABLE_ICON_NAMES.filter((name) => name.toLowerCase().includes(q)) : AVAILABLE_ICON_NAMES;
  }, [iconQuery]);
  const titleId = React.useId();
  const encLabelId = React.useId();
  const paramInputId = React.useId();
  const reactiveLedId = React.useId();
  const stayLitId = React.useId();
  const showTitleId = React.useId();
  const titleSizeId = React.useId();
  const bgStyleId = React.useId();
  const cornerRadiusId = React.useId();
  const catalog = useCatalog();
  const browseActions = () => catalog?.show();
  return (
    <aside className="min-h-0 bg-[var(--bg-sidebar)] border-l border-[var(--border-subtle)] flex flex-col overflow-hidden">
      {library && <MediaLibrary clips={mediaLibrary} onStored={onMediaStored} onUse={library.use} onClose={() => setLibrary(null)} />}
      <div className="shrink-0 min-h-[52px] px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <h2 className="text-[13.5px] font-bold text-[var(--text-primary)] tracking-tight">
          {surface === "zone"
            ? "Touch Zone"
            : surface === "strip"
            ? "Touch Strip"
            : surface === "encoder"
            ? "Rotary Encoder"
            : "Button Properties"}
        </h2>
        <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
          {surface === "zone"
            ? `Zone #${(activeZone?.index ?? 0) + 1}`
            : surface === "strip"
            ? `${activeDevice.touchStrip?.pixelWidth ?? 0}×${activeDevice.touchStrip?.pixelHeight ?? 0}`
            : surface === "encoder"
            ? `Knob #${(activeEncoder?.index ?? 0) + 1}`
            : `Key #${activeKey.index + 1}`}
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3.5">

        {surface === "key" && (
        <div className="flex items-center gap-3">
          <div
            style={{
              borderRadius: `${activeKey.cornerRadius}px`,
              background:
                clipFor(activeKey.media)
                  ? "#0B0D14"
                  : activeKey.backgroundStyle === "Gradient"
                  ? `radial-gradient(circle at 50% 30%, ${activeKey.accentColor}55, ${activeKey.bgColor})`
                  : activeKey.bgColor,
            }}
            className={`relative w-16 h-16 overflow-hidden border shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_4px_14px_rgba(0,0,0,0.4)] flex items-center justify-center shrink-0 transition-all ${
              previewDrop
                ? "border-[var(--accent-hover)] ring-2 ring-[var(--accent-primary)]/50 scale-[1.03]"
                : "border-[var(--accent-primary)]/80 hover:border-[var(--accent-hover)]"
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!previewDrop) setPreviewDrop(true);
            }}
            onDragLeave={() => setPreviewDrop(false)}
            onDrop={(event) => {
              event.preventDefault();
              setPreviewDrop(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void ingestFile(file, "key", activeKey.index);
            }}
          >
            {clipFor(activeKey.media) ? (
              <ScreenFace
                clip={clipFor(activeKey.media)}
                config={activeKey.media}
                iconName={activeKey.iconName}
                accent={activeKey.accentColor}
                title={activeKey.title}
                showTitle={activeKey.showTitle}
                titleSize={activeKey.titleSize}
                iconSize={26}
                className="absolute inset-0"
              />
            ) : activeKey.actionId === "media.now_playing" && face?.mediaArtDataUrl ? (
              <img src={face.mediaArtDataUrl} alt="" className="w-full h-full object-cover" draggable={false} />
            ) : (
              <DeckIcon
                name={liveKeyLook(activeKey.actionId, activeKey.title, activeKey.iconName, activeKey.media ? null : face, activeKey.actionParam).icon}
                size={26}
                color={activeKey.accentColor}
              />
            )}
            {previewDrop && (
              <span className="absolute inset-0 bg-[var(--accent-soft)]/85 backdrop-blur-[1px] flex items-center justify-center text-[10px] font-semibold text-white">
                Drop
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <label htmlFor={titleId} className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">Title</label>
            <input
              id={titleId}
              value={activeKey.title}
              placeholder="Button title…"
              onChange={(e) => updateSelectedKey({ title: e.target.value })}
              className="w-full h-9 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors"
            />
            {(() => {
              const look = liveKeyLook(activeKey.actionId, activeKey.title, activeKey.iconName, activeKey.media ? null : face, activeKey.actionParam);
              if (look.title === activeKey.title && look.level == null) return null;
              return (
                <div className="mt-1.5 flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-[var(--status-success)] truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] shrink-0" aria-hidden />
                    <span className="truncate">Live · {look.title}</span>
                  </div>
                  {look.level != null && <LevelMeter percent={look.level} accent={activeKey.accentColor} muted={look.muted} />}
                </div>
              );
            })()}
          </div>
        </div>
        )}

        {surface !== "encoder" && surface !== "zone" && (
          <MediaConfigurator
            title={
              surface === "strip"
                ? "Strip image"
                : "Key screen"
            }
            pixelLabel={
              surface === "strip"
                ? `Touch strip ${activeDevice.touchStrip?.pixelWidth ?? 0}×${activeDevice.touchStrip?.pixelHeight ?? 0}px`
                : `Key ${activeDevice.keys.pixelWidth}×${activeDevice.keys.pixelHeight}px · ${activeDevice.keys.rotation}°`
            }
            config={currentMedia()}
            clip={clipFor(currentMedia())}
            onBrowse={() => {
              const target: ScreenTarget = surface === "strip" ? surface : "key";
              const index = target === "key" ? activeKey.index : surfaceIndex;
              setLibrary({ use: clip => assignMedia(target, index, { mediaId: clip.id, fit: "cover", loopPlayback: true, speed: 1 }) });
            }}
            onUpload={() => fileRef.current?.click()}
            onSample={() => {
              const target: ScreenTarget = surface === "strip" ? surface : "key";
              const index = target === "key" ? activeKey.index : surfaceIndex;
              void useSampleAnimation(target, index);
            }}
            onChange={patchCurrentMedia}
            onClear={() => {
              const target: ScreenTarget = surface === "strip" ? surface : "key";
              const index = target === "key" ? activeKey.index : surfaceIndex;
              assignMedia(target, index, null);
            }}
          />
        )}

        {surface === "zone" && activeZone && <TouchWidgetInspector
          key={activeZone.index}
          zone={activeZone} face={face}
          onChange={patch => updateSelectedZone(activeZone.index, patch)}
          mediaControls={(
          <MediaConfigurator
            title="Zone artwork"
            pixelLabel={`Zone ${(activeDevice.touchStrip?.pixelWidth ?? 800) / (activeDevice.touchStrip?.zones ?? 4)}×${activeDevice.touchStrip?.pixelHeight ?? 100}px`}
            config={currentMedia()}
            clip={clipFor(currentMedia())}
            onBrowse={() => {
              const target: ScreenTarget = "zone";
              const index = surfaceIndex;
              setLibrary({ use: clip => assignMedia(target, index, { mediaId: clip.id, fit: "cover", loopPlayback: true, speed: 1 }) });
            }}
            onUpload={() => fileRef.current?.click()}
            onSample={() => {
              const target: ScreenTarget = "zone";
              const index = surfaceIndex;
              void useSampleAnimation(target, index);
            }}
            onChange={patchCurrentMedia}
            onClear={() => {
              const target: ScreenTarget = "zone";
              const index = surfaceIndex;
              assignMedia(target, index, null);
            }}
          />
          )}
          tapControls={<>
            <ActionBinding label="On tap" onBrowse={browseActions}
              actionId={activeZone.tapActionId.startsWith("battery.") ? "none" : activeZone.tapActionId}
              actionParam={activeZone.tapActionParam ?? ""} choices={allActionTemplates}
              recording={hotkeyTarget === "zone"} onRecord={() => setHotkeyTarget("zone")}
              onChange={(actionId, actionParam) => updateSelectedZone(activeZone.index, {
                ...independentTouchPatch(activeZone), tapActionId: actionId, tapActionParam: actionParam,
              })}
              paramOptions={paramOptionsFor(activeZone.tapActionId)} />
            {activeZone.tapActionId.startsWith("obs.") && <ObsConnection obsSettings={obsSettings} onSave={saveObs} />}
          </>}
        />}

        {surface === "strip" && (
          <div className="flex flex-col gap-2.5">
            {onStripModeChange && (
              <div className="p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] df-card-surface flex flex-col gap-2">
                <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">Full-strip live mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: "", label: "Zones", hint: "4 widgets" },
                    { id: "now_playing", label: "Now Playing", hint: "Art + info" },
                    { id: "queue", label: "Up Next", hint: "Spotify queue" },
                  ] as const).map((opt) => {
                    const active = stripMode === opt.id;
                    return (
                      <button
                        key={opt.id || "zones"}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onStripModeChange(opt.id)}
                        className={`px-2 py-2 rounded-md border text-center cursor-pointer transition-all ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                        <div className="text-[9.5px] opacity-75 mt-0.5">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
                {stripMode !== "" && onStripArtFitChange && (
                  <div className="pt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--text-secondary)]">Album art fit</span>
                    <div className="flex gap-1">
                      {([
                        { id: "stretch", label: "Stretch" },
                        { id: "contain", label: "Square" },
                      ] as const).map((fit) => (
                        <button
                          key={fit.id}
                          type="button"
                          aria-pressed={stripArtFit === fit.id}
                          onClick={() => onStripArtFitChange(fit.id)}
                          className={`px-2 py-1 rounded text-[10.5px] font-medium border cursor-pointer transition-colors ${
                            stripArtFit === fit.id
                              ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {fit.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-[10.5px] leading-snug text-[var(--text-secondary)]">
                  {stripMode === "queue"
                    ? "Window 1 shows Now Playing; windows 2–4 show your next 3 Spotify queue tracks. Connect Spotify in Settings → Devices & integrations."
                    : stripMode === "now_playing"
                    ? "Spans album cover, Now Playing title & artist, live progress bar, and Up Next across all 4 touch windows. Falls back to zone widgets when stopped."
                    : "Each touch window shows its own widget. Pick Now Playing or Up Next to turn the whole strip into a live music bar."}
                </p>
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              A custom full-strip image covers all zones and takes priority over full-strip live modes.
            </p>
          </div>
        )}

        {surface === "encoder" && activeEncoder && (() => {
          const ledColor = (
            activeEncoder.ledColor ||
            DEFAULT_KNOB_LED_COLORS[activeEncoder.index] ||
            "#35C98B"
          ).toUpperCase();
          const ledOff = ledColor === "#000000";
          return (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor={encLabelId} className="text-[11.5px] text-[var(--text-secondary)]">Label</label>
              <input
                id={encLabelId}
                value={activeEncoder.label}
                onChange={(e) => updateSelectedEncoder(activeEncoder.index, { label: e.target.value })}
                className="w-full h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] outline-none transition-colors"
              />
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] df-card-surface flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                  Knob LED Light
                </span>
                <span className="flex items-center gap-1.5 text-[10.5px] font-mono text-[var(--text-secondary)]">
                  <span
                    style={{
                      backgroundColor: ledOff ? "transparent" : ledColor,
                      borderColor: ledOff ? "var(--border-strong)" : ledColor,
                    }}
                    className="w-2.5 h-2.5 rounded-full border"
                  />
                  {ledOff ? "OFF" : ledColor}
                </span>
              </div>
              <div className="grid grid-cols-6 items-center gap-2">
                {KNOB_LED_PRESETS.map((hex) => {
                  const selected = ledColor === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={hex}
                      aria-label={`Set knob LED to ${hex}`}
                      aria-pressed={selected}
                      onClick={() => onKnobLedChange(activeEncoder.index, hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-6 h-6 rounded-md justify-self-center cursor-pointer active:scale-95 transition-transform ${
                        selected
                          ? "ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                          : "border border-white/15 hover:scale-105"
                      }`}
                    />
                  );
                })}
                <button
                  type="button"
                  aria-pressed={ledOff}
                  onClick={() => onKnobLedChange(activeEncoder.index, "#000000")}
                  className={`col-span-2 h-7 rounded-md text-[10.5px] font-medium border cursor-pointer transition-colors ${
                    ledOff
                      ? "bg-[var(--accent-soft)] border-[var(--accent-primary)] text-white"
                      : "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  Off
                </button>
                <label
                  title="Custom RGB color"
                  className="col-span-2 h-7 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20 flex items-center justify-center gap-1 cursor-pointer transition-all"
                >
                  <input
                    type="color"
                    aria-label="Custom knob LED color"
                    value={ledOff ? "#000000" : ledColor}
                    onChange={(e) => onKnobLedChange(activeEncoder.index, e.target.value.toUpperCase())}
                    className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer focus-ring-none"
                  />
                  <span className="text-[10.5px] text-[var(--text-secondary)]">Pick</span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onKnobLedChange("all", ledColor)}
                  title="Apply this color to all four knob LEDs"
                  aria-label="Apply this color to all four knob LEDs"
                  className="min-w-0 min-h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.98] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-all"
                >
                  Apply to all
                </button>
                <button
                  type="button"
                  onClick={onResetKnobLeds}
                  className="min-w-0 min-h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--status-warning)] hover:bg-[var(--bg-elevated)] active:scale-[0.98] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-all"
                >
                  Reset LEDs
                </button>
                {profileColorStrip && (
                  <button
                    type="button"
                    onClick={() => onKnobLedChange("all", profileColorStrip)}
                    title={`Set all 4 knobs to profile accent (${profileColorStrip})`}
                    className="min-w-0 min-h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.98] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer flex items-center justify-center gap-1.5 transition-all"
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: profileColorStrip }} />
                    <span className="truncate">Match profile</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onApplyKnobLedsToAllPages}
                  title="Copy this page's 4 knob LED colors to every page in this profile"
                  className="min-w-0 min-h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.98] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-all"
                >
                  All pages
                </button>
              </div>
              <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                <span className="text-[10.5px] text-[var(--text-muted)]">Palettes</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {KNOB_LED_PALETTES.map((palette) => (
                    <button
                      key={palette.name}
                      type="button"
                      onClick={() => onApplyKnobLedPalette(palette.colors, palette.name)}
                      className="h-7 px-2 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.98] flex items-center justify-between gap-1.5 cursor-pointer transition-all"
                    >
                      <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">{palette.name}</span>
                      <span className="flex items-center gap-0.5">
                        {palette.colors.map((c, idx) => (
                          <span key={idx} className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="pt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <label htmlFor={reactiveLedId} className="cursor-pointer select-none">
                  <div className="text-[11px] font-medium text-[var(--text-primary)]">Reactive LED</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Turns red when muted; highlights when active
                  </div>
                </label>
                <ToggleSwitch
                  id={reactiveLedId}
                  checked={!!activeEncoder.ledReactive}
                  ariaLabel="Toggle reactive knob LED"
                  onChange={() => updateSelectedEncoder(activeEncoder.index, { ledReactive: !activeEncoder.ledReactive })}
                />
              </div>
              <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                <span className="text-[10.5px] text-[var(--text-muted)]">LED Animation</span>
                <div role="group" aria-label="LED animation" className="grid grid-cols-3 gap-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] p-0.5 rounded-md">
                  {(["static", "breathe", "rainbow"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={knobLedEffect === mode}
                      onClick={() => onKnobLedEffectChange(mode)}
                      className={`h-6 rounded-[4px] text-[10.5px] font-medium capitalize cursor-pointer border transition-all ${
                        knobLedEffect === mode
                          ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)] font-semibold shadow-xs"
                          : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {(["cw", "ccw", "push"] as const).map((field) => {
              const stored = field === "cw" ? activeEncoder.cwAction : field === "ccw" ? activeEncoder.ccwAction : activeEncoder.pushAction;
              const param = field === "cw" ? activeEncoder.cwParam : field === "ccw" ? activeEncoder.ccwParam : activeEncoder.pushParam;
              const split = splitStoredBinding(stored, param, allActionTemplates.map((item) => item.id));
              return (
                <ActionBinding
                  key={field}
                  onBrowse={browseActions}
                  label={field === "cw" ? "Turn right" : field === "ccw" ? "Turn left" : "Press"}
                  actionId={split.actionId}
                  actionParam={split.actionParam}
                  choices={allActionTemplates}
                  recording={hotkeyTarget === field}
                  onRecord={() => setHotkeyTarget(field)}
                  onChange={(actionId, actionParam) => {
                    const patch =
                      field === "cw"
                        ? { cwAction: actionId, cwParam: actionParam }
                        : field === "ccw"
                        ? { ccwAction: actionId, ccwParam: actionParam }
                        : { pushAction: actionId, pushParam: actionParam };
                    updateSelectedEncoder(activeEncoder.index, patch);
                  }}
                  paramOptions={paramOptionsFor(split.actionId)}
                />
              );
            })}
            {[activeEncoder.cwAction, activeEncoder.ccwAction, activeEncoder.pushAction].some((action) =>
              action.startsWith("obs.")
            ) && <ObsConnection obsSettings={obsSettings} onSave={saveObs} />}
          </div>
          );
        })()}

        {surface === "key" && (
        <>
        <ActionBinding
          label="Tap"
          onBrowse={browseActions}
          actionId={activeKey.actionId}
          actionParam={activeKey.actionParam}
          choices={allActionTemplates}
          recording={hotkeyTarget === "key"}
          onRecord={() => setHotkeyTarget("key")}
          onChange={(actionId, actionParam) => {
            const tpl = allActionTemplates.find((item) => item.id === actionId);
            const macro = actionId === "macro.run" ? macros.find((item) => item.id === actionParam) : undefined;
            updateSelectedKey({
              actionId,
              actionParam,
              ...(macro
                ? {
                    title: macro.name,
                    subtitle: "MACRO",
                    actionLabel: `Macro: ${macro.name}`,
                    actionCategory: "Macro",
                    iconName: "Zap",
                    accentColor: "#8B5CF6",
                    bgColor: "#231B38",
                  }
                : tpl && actionId !== activeKey.actionId
                ? {
                    actionLabel: tpl.actionLabel,
                    actionCategory: tpl.category,
                    iconName: tpl.iconName,
                    accentColor: tpl.accentColor,
                    bgColor: tpl.bgColor,
                    subtitle: actionNeedsParam(actionId) && !actionId.startsWith("hotkey.") && !actionId.startsWith("timer.") && actionId !== "audio.scene" ? actionParam : tpl.subtitle,
                  }
                : {}),
            });
          }}
          paramOptions={paramOptionsFor(activeKey.actionId)}
        />
        {activeKey.actionId.startsWith("obs.") && (
          <ObsConnection obsSettings={obsSettings} onSave={saveObs} />
        )}

        {/* Segmented Tabs: General (Action) | Icon (Appearance) | Advanced (Behavior) */}
        <div
          role="tablist"
          aria-label="Button properties"
          onKeyDown={(e) => {
            const tabs = ["Action", "Appearance", "Behavior"] as const;
            const idx = tabs.indexOf(inspectorTab);
            let nextIdx = -1;
            if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
            else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === "Home") nextIdx = 0;
            else if (e.key === "End") nextIdx = tabs.length - 1;
            if (nextIdx !== -1) {
              e.preventDefault();
              const nextTab = tabs[nextIdx];
              setInspectorTab(nextTab);
              document.getElementById(`inspector-tab-${nextTab}`)?.focus();
            }
          }}
          className="grid grid-cols-3 gap-0.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] p-0.5 rounded-md"
        >
          {(["Action", "Appearance", "Behavior"] as const).map((tab) => (
            <button
              key={tab}
              id={`inspector-tab-${tab}`}
              type="button"
              role="tab"
              tabIndex={inspectorTab === tab ? 0 : -1}
              aria-selected={inspectorTab === tab}
              aria-controls={`inspector-panel-${tab}`}
              onClick={() => setInspectorTab(tab)}
              className={`h-7 rounded text-[11.5px] font-medium cursor-pointer transition-all border ${
                inspectorTab === tab
                  ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)] font-semibold shadow-xs"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
              }`}
            >
              {tab === "Action" ? "General" : tab === "Appearance" ? "Icon" : "Advanced"}
            </button>
          ))}
        </div>

        {inspectorTab === "Action" && (
          <div id="inspector-panel-Action" role="tabpanel" aria-labelledby="inspector-tab-Action" className="flex flex-col gap-3 animate-fade-in">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Gestures</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)] px-0.5 -mt-1.5">
              A double-press waits a moment so it can be told apart from a tap. A hold runs when the key stays down.
            </p>
            <div className="p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] df-card-surface flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={stayLitId} className="text-[11.5px] font-semibold text-[var(--text-primary)] cursor-pointer select-none">Stay lit</label>
                <ToggleSwitch
                  id={stayLitId}
                  checked={activeKey.latch === true}
                  ariaLabel="Stay lit"
                  onChange={() => updateSelectedKey({ latch: !activeKey.latch })}
                />
              </div>
              <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                After a press the key reads ON until you press it again. Apply to Device to show that on the deck.
              </p>
            </div>
            {(["doublePress", "hold"] as const).map((which) => {
              const label = which === "doublePress" ? "Double-press" : "Hold";
              const target = which === "doublePress" ? "double" : "hold";
              const gesture = activeKey[which];
              const choices = [{ id: "none", actionLabel: "Not set", title: "Not set", category: "System", defaultParam: "" }, ...allActionTemplates];
              return (
                <ActionBinding
                  key={which}
                  onBrowse={browseActions}
                  label={label}
                  actionId={gesture?.actionId || "none"}
                  actionParam={gesture?.actionParam ?? ""}
                  choices={choices}
                  recording={hotkeyTarget === target}
                  onRecord={() => setHotkeyTarget(target)}
                  onChange={(actionId, actionParam) => {
                    if (!actionId || actionId === "none") {
                      updateSelectedKey({ [which]: null });
                      return;
                    }
                    const tpl = allActionTemplates.find((item) => item.id === actionId);
                    updateSelectedKey({
                      [which]: {
                        actionId,
                        actionParam,
                        actionLabel: tpl && actionId !== gesture?.actionId ? tpl.actionLabel : gesture?.actionLabel || tpl?.actionLabel || actionId,
                      },
                    });
                  }}
                  paramOptions={paramOptionsFor(gesture?.actionId || "none")}
                />
              );
            })}
            {!activeKey.actionId.startsWith("obs.") && [activeKey.doublePress?.actionId, activeKey.hold?.actionId].some((action) => action?.startsWith("obs.")) && (
              <ObsConnection obsSettings={obsSettings} onSave={saveObs} />
            )}
            <div className="pt-2 border-t border-[var(--border-subtle)]/70">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] px-0.5">Key Face</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] df-card-surface flex flex-col gap-2.5">
              {/* Show Title Toggle */}
              <div className="flex items-center justify-between">
                <label htmlFor={showTitleId} className="text-xs text-[var(--text-secondary)] cursor-pointer select-none">Show Title</label>
                <ToggleSwitch
                  id={showTitleId}
                  checked={activeKey.showTitle}
                  ariaLabel="Show Title"
                  onChange={() => updateSelectedKey({ showTitle: !activeKey.showTitle })}
                />
              </div>

              {/* Title Size */}
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={titleSizeId} className="text-xs text-[var(--text-secondary)]">Title Size</label>
                <select
                  id={titleSizeId}
                  aria-label="Title Size"
                  value={activeKey.titleSize}
                  onChange={(e) =>
                    updateSelectedKey({
                      titleSize: e.target.value as "Small" | "Medium" | "Large",
                    })
                  }
                  className="df-select w-36 h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] outline-none cursor-pointer transition-colors"
                >
                  <option value="Small" className="bg-[var(--bg-panel)]">Small</option>
                  <option value="Medium" className="bg-[var(--bg-panel)]">Medium</option>
                  <option value="Large" className="bg-[var(--bg-panel)]">Large</option>
                </select>
              </div>

              {/* Background */}
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={bgStyleId} className="text-xs text-[var(--text-secondary)]">Background</label>
                <select
                  id={bgStyleId}
                  aria-label="Background style"
                  value={activeKey.backgroundStyle}
                  onChange={(e) =>
                    updateSelectedKey({
                      backgroundStyle: e.target.value as "Gradient" | "Solid" | "Image",
                    })
                  }
                  className="df-select w-36 h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] outline-none cursor-pointer transition-colors"
                >
                  <option value="Gradient" className="bg-[var(--bg-panel)]">Gradient</option>
                  <option value="Solid" className="bg-[var(--bg-panel)]">Solid Surface</option>
                  <option value="Image" className="bg-[var(--bg-panel)]">Image / GIF</option>
                </select>
              </div>

              {/* Gradient Color Swatches */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-xs text-[var(--text-secondary)]">Accent</span>
                <div className="flex items-center gap-1.5">
                  {[
                    ["#F16B79", "#2A1521", "Rose"],
                    ["#8B5CF6", "#231B38", "Violet"],
                    ["#56B9F2", "#132235", "Sky"],
                    ["#35C98B", "#112822", "Mint"],
                    ["#F4B860", "#2A2215", "Gold"],
                  ].map(([acc, bg, label]) => (
                    <button
                      key={acc}
                      type="button"
                      title={label}
                      aria-label={`Use ${label} color swatch`}
                      aria-pressed={activeKey.accentColor === acc}
                      onClick={() => updateSelectedKey({ accentColor: acc, bgColor: bg })}
                      style={{ backgroundColor: acc }}
                      className={`w-6 h-6 rounded-md border cursor-pointer active:scale-95 transition-transform ${
                        activeKey.accentColor === acc
                          ? "border-white ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-panel)] scale-110 shadow-sm"
                          : "border-white/15 hover:scale-105"
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Rounded Corners Slider */}
              <div className="pt-0.5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
                  <label htmlFor={cornerRadiusId}>Rounded Corners</label>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">{activeKey.cornerRadius} px</span>
                </div>
                <input
                  id={cornerRadiusId}
                  aria-label="Rounded Corners"
                  type="range"
                  min={2}
                  max={18}
                  value={activeKey.cornerRadius}
                  onChange={(e) =>
                    updateSelectedKey({ cornerRadius: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-primary)] cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {inspectorTab === "Appearance" && (
          <div id="inspector-panel-Appearance" role="tabpanel" aria-labelledby="inspector-tab-Appearance" className="flex flex-col gap-2.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-secondary)]">Vector Icons</span>
              <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">{filteredIcons.length}</span>
            </div>
            <div className="flex items-center gap-2 h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20 transition-all">
              <Search size={13} className="text-[var(--text-muted)] shrink-0" />
              <input
                aria-label="Search vector icons"
                value={iconQuery}
                onChange={(e) => setIconQuery(e.target.value)}
                placeholder="Filter icons (Mic, Play, Cpu…)"
                className="flex-1 min-w-0 bg-transparent outline-none focus-ring-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              {iconQuery && (
                <button
                  type="button"
                  aria-label="Clear vector icon search"
                  onClick={() => setIconQuery("")}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5 max-h-48 overflow-y-auto p-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-md">
              {filteredIcons.length === 0 ? (
                <span className="col-span-5 text-[11px] text-[var(--text-muted)] p-2 text-center">No icons match “{iconQuery.trim()}”.</span>
              ) : filteredIcons.map((ico) => (
                <button
                  key={ico}
                  type="button"
                  onClick={() => updateSelectedKey({ iconName: ico })}
                  title={ico}
                  aria-label={`Select ${ico} icon`}
                  aria-pressed={activeKey.iconName === ico}
                  className={`h-9 rounded-md flex items-center justify-center cursor-pointer transition-all active:scale-[0.95] ${
                    activeKey.iconName === ico
                      ? "bg-[var(--accent-soft)] border border-[var(--accent-primary)] text-white shadow-xs"
                      : "border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <DeckIcon name={ico} size={16} />
                </button>
              ))}
            </div>
            <div className="pt-1 border-t border-[var(--border-subtle)]">
              <BrandIconPicker
                onPick={(file, icon) => {
                  void ingestFile(file, "key", activeKey.index);
                  triggerToast(`Set the ${icon.title} logo on key #${activeKey.index + 1}`, "success");
                }}
              />
            </div>
          </div>
        )}

        {inspectorTab === "Behavior" && (
          <div id="inspector-panel-Behavior" role="tabpanel" aria-labelledby="inspector-tab-Behavior" className="flex flex-col gap-3 animate-fade-in">
            <div>
              <label htmlFor={paramInputId} className="block text-xs text-[var(--text-secondary)] mb-1">
                Command / Parameter
              </label>
              <input
                id={paramInputId}
                value={activeKey.actionParam}
                onChange={(e) => updateSelectedKey({ actionParam: e.target.value })}
                className="w-full h-8 px-2.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-xs font-mono text-[var(--text-primary)] outline-none transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const newTpl: ActionTemplate = {
                  id: `${activeKey.actionId}.user.${Date.now()}`,
                  title: activeKey.title || "Custom Action",
                  subtitle: activeKey.subtitle || "CUSTOM",
                  category: "Custom",
                  iconName: activeKey.iconName,
                  actionLabel: `Custom: ${activeKey.title} (${activeKey.actionParam})`,
                  defaultParam: activeKey.actionParam,
                  accentColor: activeKey.accentColor,
                  bgColor: activeKey.bgColor,
                  description: `Saved custom preset → ${activeKey.actionParam}`,
                };
                setCustomActions((prev) => [newTpl, ...prev]);
                setActionCategoryFilter("Custom");
                triggerToast(`Saved "${activeKey.title}" to ★ Custom Actions catalog!`, "success");
              }}
              className="w-full h-8 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-primary)]/50 hover:bg-[var(--accent-primary)] active:scale-[0.98] text-xs font-semibold text-[var(--accent-text)] hover:text-white flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Star size={13} />
              <span>Save to Custom Actions Library</span>
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setClipboardKey(JSON.parse(JSON.stringify(activeKey)));
                  triggerToast(`Copied Key #${activeKey.index + 1}`, "info");
                }}
                className="flex-1 h-8 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98] text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <Copy size={12} />
                <span>Copy</span>
              </button>
              <button
                type="button"
                disabled={!clipboardKey}
                onClick={() => {
                  if (!clipboardKey) return;
                  updateSelectedKey({
                    ...clipboardKey,
                    index: activeKey.index,
                  });
                  triggerToast(`Pasted to Key #${activeKey.index + 1}`, "success");
                }}
                className="flex-1 h-8 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98] disabled:opacity-40 disabled:hover:bg-[var(--bg-panel)] disabled:hover:border-[var(--border-subtle)] disabled:active:scale-100 disabled:cursor-default text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <ClipboardPaste size={12} />
                <span>Paste</span>
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {surface === "key" && (
      <div className="shrink-0 flex items-center gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <button
          type="button"
          onClick={handleTestSelectedAction}
          className="flex-1 h-9 rounded-md bg-[var(--bg-panel)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:border-[var(--accent-primary)] active:scale-[0.98] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
        >
          <Play size={13} />
          <span>Test Action</span>
        </button>
        <button
          type="button"
          onClick={handleClearSelectedKey}
          title="Clear this key in the editor. Apply to Device to update the physical key."
          aria-label="Clear Key in Editor"
          className="h-9 px-3 rounded-md bg-transparent border border-[var(--border-subtle)] hover:border-[var(--status-error)]/60 hover:bg-[var(--status-error)]/10 active:scale-[0.98] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0"
        >
          <Trash2 size={12} />
          <span>Clear</span>
        </button>
      </div>
      )}
    </aside>
  );
};
