import type { DeckFaceState, TouchZoneConfig } from "../types/deckforge";
import { supportsArt, touchLevel, touchWidget } from "../lib/touchWidgets";
import { liveZoneValue } from "./LiveFace";

/** Shared by the deck canvas, touchscreen studio, and inspector. */
export function TouchWidgetFace({ zone, face }: { zone: TouchZoneConfig; face: DeckFaceState | null }) {
  const widget = touchWidget(zone);
  const level = touchLevel(zone, face);
  const value = liveZoneValue(zone.tapActionId, zone.valueText, face, zone.tapActionParam, zone.widget);
  const art = !zone.media && supportsArt(widget.source) && widget.style !== "minimal" ? face?.mediaArtDataUrl ?? null : null;

  if (art && widget.style === "cover") {
    return (
      <div className="touch-widget-face touch-widget-cover" style={{ "--widget-accent": zone.accentColor } as React.CSSProperties}>
        <img src={art} alt="" className="touch-widget-cover-img" draggable={false} />
        <span className="touch-widget-cover-caption" title={value}>{value || zone.label}</span>
      </div>
    );
  }

  if (art) {
    return (
      <div className={`touch-widget-face touch-widget-${widget.style} touch-widget-with-art`} style={{ "--widget-accent": zone.accentColor } as React.CSSProperties}>
        <img src={art} alt="" className="touch-widget-thumb" draggable={false} />
        <div className="touch-widget-art-text">
          <span className="touch-widget-label">{zone.label || "\u00a0"}</span>
          <span className="touch-widget-value" title={value}>{value}</span>
        </div>
      </div>
    );
  }

  return <div className={`touch-widget-face touch-widget-${widget.style}`} style={{ "--widget-accent": zone.accentColor } as React.CSSProperties}>
    <span className="touch-widget-label">{zone.label || "\u00a0"}</span>
    <span className="touch-widget-value" title={value}>{value}</span>
    {widget.style === "bar" && level != null && <div className="touch-widget-track" role="meter" aria-label={`${zone.label} level`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level}>
      <span style={{ width: `${Math.max(0, Math.min(100, level))}%` }} />
    </div>}
  </div>;
}
