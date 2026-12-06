import React, { useState } from "react";
import { Film, ImagePlus, Search, Trash2, Type, Upload, X } from "lucide-react";
import type { KeyConfig, MediaPreview, ScreenMediaConfig } from "../types/deckforge";
import { AVAILABLE_ICON_NAMES, DeckIcon } from "./DeckIcon";
import { ScreenFace } from "./ScreenFace";
import { BrandIconPicker } from "./BrandIconPicker";
import { ToggleSwitch } from "./ToggleSwitch";

type LayerId = "picture" | "title" | "icon" | "background";

const LOOKS: { name: string; accent: string; bg: string }[] = [
  { name: "Violet", accent: "#8B5CF6", bg: "#231B38" },
  { name: "Sky", accent: "#56B9F2", bg: "#132235" },
  { name: "Mint", accent: "#35C98B", bg: "#112822" },
  { name: "Gold", accent: "#F4B860", bg: "#2A2215" },
  { name: "Rose", accent: "#F16B79", bg: "#2A1521" },
];

function KeyCap({
  keyConfig,
  clip,
  pixelWidth,
  pixelHeight,
  scale,
}: {
  keyConfig: KeyConfig;
  clip: MediaPreview | null;
  pixelWidth: number;
  pixelHeight: number;
  scale: number;
}) {
  const background = clip
    ? "#0B0D14"
    : keyConfig.backgroundStyle === "Gradient"
      ? `radial-gradient(circle at 50% 28%, ${keyConfig.accentColor}55, ${keyConfig.bgColor})`
      : keyConfig.bgColor;
  return (
    <div style={{ width: pixelWidth * scale, height: pixelHeight * scale }}>
      <div
        style={{
          width: pixelWidth,
          height: pixelHeight,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          borderRadius: keyConfig.cornerRadius,
          background,
        }}
        className="relative overflow-hidden border border-[var(--border-strong)]"
      >
        {clip ? (
          <ScreenFace
            clip={clip}
            config={keyConfig.media}
            iconName={keyConfig.iconName}
            accent={keyConfig.accentColor}
            title={keyConfig.title}
            showTitle={keyConfig.showTitle}
            titleSize={keyConfig.titleSize}
            iconSize={28}
            className="absolute inset-0"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1">
            <span
              className="flex items-center justify-center rounded-lg"
              style={{
                width: 36,
                height: 36,
                backgroundColor: `${keyConfig.accentColor}22`,
                border: `1px solid ${keyConfig.accentColor}66`,
              }}
            >
              <DeckIcon name={keyConfig.iconName} size={20} color={keyConfig.accentColor} />
            </span>
            {keyConfig.showTitle && (
              <span
                className={`max-w-[100px] truncate px-1 text-center font-semibold text-[var(--text-primary)] ${
                  keyConfig.titleSize === "Small" ? "text-[10px]" : keyConfig.titleSize === "Large" ? "text-[14px]" : "text-[12px]"
                }`}
              >
                {keyConfig.title}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const IconStudio: React.FC<{
  keys: KeyConfig[];
  columns: number;
  selectedIndex: number;
  clip: MediaPreview | null;
  pixelWidth: number;
  pixelHeight: number;
  onSelectKey: (index: number) => void;
  onChange: (patch: Partial<KeyConfig>) => void;
  onUpload: () => void;
  onSample: () => void;
  onClearMedia: () => void;
  onMediaPatch: (patch: Partial<ScreenMediaConfig>) => void;
  onPaintPage: () => void;
  onApply: () => void;
  onDropFile: (file: File) => void;
  onBrandPick: (file: File) => void;
}> = ({
  keys,
  columns,
  selectedIndex,
  clip,
  pixelWidth,
  pixelHeight,
  onSelectKey,
  onChange,
  onUpload,
  onSample,
  onClearMedia,
  onMediaPatch,
  onPaintPage,
  onApply,
  onDropFile,
  onBrandPick,
}) => {
  const [layer, setLayer] = useState<LayerId>("icon");
  const [canvasDrop, setCanvasDrop] = useState(false);
  const [iconQuery, setIconQuery] = useState("");
  const filteredIcons = React.useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return q ? AVAILABLE_ICON_NAMES.filter((name) => name.toLowerCase().includes(q)) : AVAILABLE_ICON_NAMES;
  }, [iconQuery]);
  const titleInputId = React.useId();
  const showTitleId = React.useId();
  const loopAnimId = React.useId();
  const speedId = React.useId();
  const accentColorId = React.useId();
  const surfaceColorId = React.useId();
  const cornersId = React.useId();
  const face = keys.find((item) => item.index === selectedIndex) ?? keys[0];
  if (!face) return null;
  const delays = clip ? (clip.delaysMs.length === clip.frames.length ? clip.delaysMs : clip.frames.map(() => clip.frameDelayMs || 100)) : [];
  const timing = delays.reduce((sum, value) => sum + value, 0);

  return (
    <div className="flex-1 min-h-0 grid grid-cols-[248px_minmax(0,1fr)_292px] xl:grid-cols-[288px_minmax(0,1fr)_312px] overflow-hidden animate-screen-in">
      <aside className="min-h-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] p-4 flex flex-col gap-3 overflow-y-auto">
        <div className="text-[11.5px] font-semibold tracking-wide text-[var(--text-secondary)]">This page</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(columns, 5))}, minmax(0, 1fr))` }}>
          {keys.map((item) => {
            const selected = item.index === face.index;
            return (
              <button
                key={item.index}
                type="button"
                title={item.title}
                aria-label={item.title || `Key ${item.index + 1}`}
                aria-pressed={selected}
                onClick={() => onSelectKey(item.index)}
                className={`group relative flex aspect-square w-full items-center justify-center rounded-lg border cursor-pointer active:scale-[0.96] transition-all ${
                  selected ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/50 ring-offset-2 ring-offset-[var(--bg-sidebar)] shadow-md" : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:-translate-y-[0.5px]"
                }`}
                style={{
                  background: item.media
                    ? "#0B0D14"
                    : item.backgroundStyle === "Gradient"
                      ? `radial-gradient(circle at 50% 28%, ${item.accentColor}55, ${item.bgColor})`
                      : item.bgColor,
                }}
              >
                <span
                  aria-hidden
                  className={`pointer-events-none absolute left-1 top-1 px-1 rounded text-[8.5px] font-mono tabular-nums leading-tight transition-opacity ${
                    selected ? "bg-[var(--accent-primary)] text-white opacity-90" : "bg-black/55 text-[var(--text-secondary)] opacity-0 group-hover:opacity-85 group-focus-visible:opacity-85"
                  }`}
                >
                  {item.index + 1}
                </span>
                <DeckIcon name={item.iconName} size={16} color={item.accentColor} />
                {item.media && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--accent-text)]" />}
              </button>
            );
          })}
        </div>
        <div className="text-xs font-semibold text-[var(--text-primary)]">{face.title || `Key ${face.index + 1}`}</div>
        <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
          Pick a key. The face you build here is the picture that key sends to the deck.
        </p>
      </aside>

      <main
        className="min-h-0 overflow-y-auto p-5 flex flex-col items-center gap-5 df-dot-grid"
        onDragOver={(event) => {
          event.preventDefault();
          if (!canvasDrop) setCanvasDrop(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setCanvasDrop(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setCanvasDrop(false);
          const file = event.dataTransfer.files?.[0];
          if (file) onDropFile(file);
        }}
      >
        <div className="flex items-end gap-3.5">
          <div className={`relative p-3.5 rounded-2xl bg-[var(--bg-panel)] border ring-1 ring-black/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_48px_rgba(0,0,0,0.5)] transition-all ${canvasDrop ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/45 scale-[1.02]" : "border-[var(--border-strong)]/80"}`}>
            <KeyCap keyConfig={face} clip={clip} pixelWidth={pixelWidth} pixelHeight={pixelHeight} scale={2.4} />
            {canvasDrop && (
              <div className="absolute inset-0 rounded-2xl bg-[var(--accent-soft)]/80 backdrop-blur-[2px] flex items-center justify-center text-xs font-semibold text-white pointer-events-none animate-fade-in">
                Drop image or GIF
              </div>
            )}
          </div>
          <div className="pb-2 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
            {pixelWidth}×{pixelHeight}
            <div className="text-[var(--text-muted)]">key {face.index + 1}</div>
            <div className="text-[10px] font-sans text-[var(--text-muted)]/80 mt-1">Drop GIF or image</div>
          </div>
        </div>

        {clip && clip.frames.length > 0 && (
          <div className="w-full max-w-[640px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/90 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Frames</span>
              <span className="text-[11px] font-mono text-[var(--text-primary)]">
                {clip.frames.length} · {timing}ms
              </span>
            </div>
            <div className="flex h-14 items-end gap-1 overflow-x-auto pb-1">
              {clip.frames.map((src, index) => (
                <div key={`${clip.id}-${index}`} className="flex h-full min-w-[28px] flex-col justify-end" style={{ flex: delays[index] || 1 }}>
                  <img src={src} alt="" className="h-9 w-full rounded-md object-cover border border-[var(--border-subtle)]" />
                  <span className="mt-1 text-center text-[9px] font-mono text-[var(--text-muted)]">{delays[index]}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="w-full max-w-[640px] relative pl-8 flex flex-col">
          <div className="absolute left-[15px] top-3 bottom-3 w-px bg-[var(--border-strong)]" />
          {(
            [
              { id: "picture" as const, title: "Picture", detail: clip ? clip.fileName : "No image yet", color: "#C084FC" },
              { id: "title" as const, title: "Title", detail: face.showTitle ? face.title || "Untitled" : "Hidden", color: "#F4F5FA" },
              { id: "icon" as const, title: "Icon", detail: face.iconName, color: face.accentColor },
              { id: "background" as const, title: "Background", detail: face.backgroundStyle, color: face.bgColor },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={layer === item.id}
              onClick={() => setLayer(item.id)}
              className={`relative mb-2 last:mb-0 w-full rounded-2xl border p-3 text-left cursor-pointer active:scale-[0.99] transition-all ${
                layer === item.id ? "border-[var(--accent-primary)] bg-[var(--bg-elevated)] shadow-md" : "border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] hover:-translate-y-[0.5px]"
              }`}
            >
              <span className={`absolute -left-6 top-4 h-4 w-4 rounded-full border-2 border-[var(--bg-app)] ring-1 ring-white/25 transition-transform ${layer === item.id ? "scale-110 ring-2 ring-[var(--accent-primary)]/60" : ""}`} style={{ background: item.color }} />
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</div>
                {layer === item.id && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-primary)]/35 text-[var(--accent-text)]">
                    Editing
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate mt-0.5">{item.detail}</div>
            </button>
          ))}
        </div>
      </main>

      <aside className="min-h-0 bg-[var(--bg-sidebar)] border-l border-[var(--border-subtle)] flex flex-col overflow-hidden">
        <div className="shrink-0 min-h-[52px] px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {layer === "picture" ? "Picture" : layer === "title" ? "Title" : layer === "icon" ? "Icon" : "Background"}
          </div>
          <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            Key #{face.index + 1}
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3">

        {layer === "picture" && (
          <div key="picture" className="flex flex-col gap-3 animate-fade-in">
            <button
              type="button"
              onClick={onUpload}
              className="h-9 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer df-cta transition-all"
            >
              <Upload size={14} />
              Upload image or GIF
            </button>
            <button
              type="button"
              onClick={onSample}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Film size={13} />
              Sample pulse
            </button>
            {clip && face.media && (
              <>
                <div role="group" aria-label="Image fit" className="grid grid-cols-3 gap-0.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] p-0.5 rounded-md">
                  {(["cover", "contain", "stretch"] as const).map((fit) => (
                    <button
                      key={fit}
                      type="button"
                      aria-pressed={face.media?.fit === fit}
                      onClick={() => onMediaPatch({ fit })}
                      className={`h-7 rounded text-[11px] capitalize cursor-pointer transition-all border ${
                        face.media?.fit === fit
                          ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)] font-semibold shadow-xs"
                          : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
                      }`}
                    >
                      {fit}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <label htmlFor={speedId}>Speed</label>
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">{face.media.speed.toFixed(2)}×</span>
                  </div>
                  <input
                    id={speedId}
                    aria-label="Animation speed"
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.25}
                    value={face.media.speed}
                    onChange={(event) => onMediaPatch({ speed: Number(event.target.value) })}
                    className="accent-[var(--accent-primary)] cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-2">
                  <label htmlFor={loopAnimId} className="text-xs text-[var(--text-secondary)] cursor-pointer select-none">Loop animation</label>
                  <ToggleSwitch
                    id={loopAnimId}
                    checked={face.media.loopPlayback}
                    ariaLabel="Loop animation"
                    onChange={() => onMediaPatch({ loopPlayback: !face.media?.loopPlayback })}
                  />
                </div>
                <button
                  type="button"
                  onClick={onClearMedia}
                  className="h-8 rounded-lg border border-[var(--status-error)]/35 hover:border-[var(--status-error)] hover:bg-[var(--status-error)]/10 active:scale-[0.98] text-xs text-[var(--status-error)] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  <Trash2 size={13} />
                  Remove picture
                </button>
              </>
            )}
            {!clip && <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">Drop a PNG, JPEG, WebP, or GIF on the canvas. A GIF plays on the key after you send the page.</p>}
          </div>
        )}

        {layer === "title" && (
          <div key="title" className="flex flex-col gap-3 animate-fade-in">
            <div className="flex flex-col gap-1">
              <label htmlFor={titleInputId} className="text-[11px] text-[var(--text-secondary)]">Title text</label>
              <input
                id={titleInputId}
                aria-label="Key title"
                value={face.title}
                onChange={(event) => onChange({ title: event.target.value })}
                className="h-9 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] text-sm text-[var(--text-primary)] outline-none transition-colors"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-2">
              <label htmlFor={showTitleId} className="text-xs text-[var(--text-secondary)] cursor-pointer select-none">Show title on key</label>
              <ToggleSwitch
                id={showTitleId}
                checked={face.showTitle}
                ariaLabel="Show title on key"
                onChange={() => onChange({ showTitle: !face.showTitle })}
              />
            </div>
            <div role="group" aria-label="Title size" className="grid grid-cols-3 gap-0.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] p-0.5 rounded-md">
              {(["Small", "Medium", "Large"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={face.titleSize === size}
                  onClick={() => onChange({ titleSize: size })}
                  className={`h-7 rounded text-[11px] cursor-pointer transition-all border ${
                    face.titleSize === size
                      ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)] font-semibold shadow-xs"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Type size={12} /> Two short words render largest on the deck.
            </p>
          </div>
        )}

        {layer === "icon" && (
          <div key="icon" className="flex flex-col gap-3 animate-fade-in">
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
            ) : filteredIcons.map((name) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={`Select ${name} icon`}
                aria-pressed={face.iconName === name}
                onClick={() => onChange({ iconName: name })}
                className={`h-9 rounded-md flex items-center justify-center cursor-pointer transition-all active:scale-[0.95] border ${
                  face.iconName === name ? "bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-xs" : "border-transparent hover:bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)]"
                }`}
              >
                <DeckIcon name={name} size={16} color={face.accentColor} />
              </button>
            ))}
          </div>
          <BrandIconPicker onPick={(file) => onBrandPick(file)} />
          </div>
        )}

        {layer === "background" && (
          <div key="background" className="flex flex-col gap-3 animate-fade-in">
            <div className="grid grid-cols-5 gap-1.5">
              {LOOKS.map((look) => (
                <button
                  key={look.name}
                  type="button"
                  title={look.name}
                  aria-label={`Use ${look.name} look`}
                  aria-pressed={face.accentColor === look.accent}
                  onClick={() => onChange({ accentColor: look.accent, bgColor: look.bg, backgroundStyle: "Gradient" })}
                  className={`h-9 rounded-lg border cursor-pointer active:scale-95 transition-transform ${face.accentColor === look.accent ? "border-white ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-sidebar)] scale-105" : "border-white/10 hover:scale-105"}`}
                  style={{ background: `linear-gradient(160deg, ${look.accent}, ${look.bg})` }}
                />
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor={accentColorId} className="text-[11px] text-[var(--text-secondary)]">Accent</label>
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">{face.accentColor.toUpperCase()}</span>
              </div>
              <input
                id={accentColorId}
                aria-label="Accent color"
                type="color"
                value={face.accentColor}
                onChange={(event) => onChange({ accentColor: event.target.value })}
                className="h-8 w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-0.5 cursor-pointer rounded-md transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor={surfaceColorId} className="text-[11px] text-[var(--text-secondary)]">Surface</label>
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">{face.bgColor.toUpperCase()}</span>
              </div>
              <input
                id={surfaceColorId}
                aria-label="Surface color"
                type="color"
                value={face.bgColor}
                onChange={(event) => onChange({ bgColor: event.target.value })}
                className="h-8 w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-0.5 cursor-pointer rounded-md transition-colors"
              />
            </div>
            <div role="group" aria-label="Background style" className="grid grid-cols-2 gap-0.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] p-0.5 rounded-md">
              {(["Gradient", "Solid"] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  aria-pressed={face.backgroundStyle === style}
                  onClick={() => onChange({ backgroundStyle: style })}
                  className={`h-7 rounded text-[11px] cursor-pointer transition-all border ${
                    face.backgroundStyle === style
                      ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)] font-semibold shadow-xs"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <label htmlFor={cornersId}>Corners</label>
                <span className="font-mono tabular-nums text-[var(--text-primary)]">{face.cornerRadius}px</span>
              </div>
              <input
                id={cornersId}
                aria-label="Corner radius"
                type="range"
                min={2}
                max={18}
                value={face.cornerRadius}
                onChange={(event) => onChange({ cornerRadius: Number(event.target.value) })}
                className="accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>
          </div>
        )}

        </div>
        <div className="shrink-0 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex flex-col gap-2">
          <button
            type="button"
            onClick={onPaintPage}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-all"
          >
            Paint this color on every key
          </button>
          <button
            type="button"
            onClick={onApply}
            className="h-9 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer df-cta transition-all"
          >
            <ImagePlus size={14} />
            Send this page to the deck
          </button>
        </div>
      </aside>
    </div>
  );
};
