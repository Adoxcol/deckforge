import "./touchWidgets.css";
import { ArrowLeft, Image as ImageIcon, PanelsTopLeft } from "lucide-react";
import { TOUCH_WIDGETS, selectTouchWidget, widgetDefinition } from "../lib/touchWidgets";
import type { DeckFaceState, DeviceDescriptor, MediaPreview, ProfilePage, ScreenMediaConfig, TouchZoneConfig } from "../types/deckforge";
import { DeckIcon } from "./DeckIcon";
import { ScreenFace } from "./ScreenFace";
import { TouchWidgetFace } from "./TouchWidgetFace";

export function TouchWidgetStudio({ page, device, selected, face, onSelect, onChange, onBack, onStrip, clipFor }: {
  page: ProfilePage; device: DeviceDescriptor; selected: number; face: DeckFaceState | null;
  onSelect: (index: number) => void; onChange: (index: number, patch: Partial<TouchZoneConfig>) => void;
  onBack: () => void; onStrip: () => void; clipFor: (config?: ScreenMediaConfig | null) => MediaPreview | null;
}) {
  const zones = page.touchZones.slice(0, device.touchStrip?.zones ?? 4);
  const active = zones.find(z => z.index === selected) ?? zones[0];
  if (!active) return null;
  return <section className="touch-studio" aria-label="Touchscreen widget studio">
    <header className="touch-studio-header">
      <button className="touch-studio-back" onClick={onBack}><ArrowLeft size={15} /> All controls</button>
      <div><h2>Touchscreen studio</h2><p>Choose content. Connect a source. Make it yours.</p></div>
    </header>
    <div className="touch-studio-body">
      <nav className="touch-widget-library" aria-label="Touchscreen widgets">
        <span className="touch-studio-eyebrow">Widgets</span>
        {TOUCH_WIDGETS.map(w => <button key={w.id} aria-pressed={widgetDefinition(active).id === w.id} onClick={() => onChange(active.index, selectTouchWidget(active, w.sources[0].id))}>
          <DeckIcon name={w.icon} size={18} /><span><strong>{w.name}</strong><small>{w.description}</small></span>
        </button>)}
      </nav>
      <div className="touch-studio-canvas">
        <div className="touch-studio-device"><span>{device.modelName}</span><span>{device.touchStrip?.pixelWidth} × {device.touchStrip?.pixelHeight}</span></div>
        {page.stripMedia && <div className="touch-studio-warning">Full-strip artwork covers these widgets on the device. <button onClick={onStrip}>Manage artwork</button></div>}
        {!page.stripMedia && (page.stripMode || page.stripNowPlaying) && <div className="touch-studio-warning">Full-strip {(page.stripMode ?? "now_playing") === "queue" ? "Up Next queue" : "Now Playing player"} covers the strip while music is playing. <button onClick={onStrip}>Manage strip</button></div>}
        <div className="touch-studio-hardware">
          <div className="touch-studio-strip" style={{ gridTemplateColumns: `repeat(${zones.length}, minmax(0, 1fr))` }}>
            {zones.map(zone => {
              const clip = clipFor(zone.media);
              return <button key={zone.index} className="touch-studio-zone" aria-pressed={zone.index === active.index} aria-label={`Edit zone ${zone.index + 1}: ${zone.label}`} onClick={() => onSelect(zone.index)}>
                {clip ? <ScreenFace clip={clip} config={zone.media} iconName="Image" accent={zone.accentColor} title={zone.label} showTitle className="absolute inset-0" /> : <TouchWidgetFace zone={zone} face={face} />}
              </button>;
            })}
          </div>
          <div className="touch-studio-zone-labels">{zones.map(z => <span key={z.index}>Zone {z.index + 1}</span>)}</div>
        </div>
        <div className="touch-studio-preview-caption"><span>Live preview</span><span>Zone {active.index + 1} selected</span></div>
        <div className="touch-studio-context"><PanelsTopLeft size={20} /><div><strong>Display and tap action are independent</strong><p>Pick what this zone shows here. Set its source, appearance, and tap action in the inspector.</p></div></div>
        <button className="touch-studio-artwork" onClick={onStrip}><ImageIcon size={15} /> Full-strip artwork</button>
      </div>
    </div>
    <footer>Changes save with this page. Use Apply to send the layout to your deck.</footer>
  </section>;
}
