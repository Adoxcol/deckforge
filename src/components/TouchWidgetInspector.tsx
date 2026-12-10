import React from "react";
import { TOUCH_WIDGETS, independentTouchPatch, selectTouchWidget, supportsArt, supportsLevel, touchWidget, widgetDefinition } from "../lib/touchWidgets";
import type { DeckFaceState, TouchZoneConfig } from "../types/deckforge";
import { TouchWidgetFace } from "./TouchWidgetFace";
import { DeckIcon } from "./DeckIcon";

export function TouchWidgetInspector({ zone, face, onChange, mediaControls, tapControls }: {
  zone: TouchZoneConfig; face: DeckFaceState | null; onChange: (patch: Partial<TouchZoneConfig>) => void;
  mediaControls: React.ReactNode; tapControls: React.ReactNode;
}) {
  const [tab, setTab] = React.useState("Content");
  const id = React.useId();
  const widget = touchWidget(zone);
  const definition = widgetDefinition(zone);
  const setWidget = (patch: Partial<typeof widget>) => onChange({ widget: { ...widget, ...patch } });
  return <div className="touch-inspector">
    <div className="touch-inspector-title"><DeckIcon name={definition.icon} size={18} /><div><strong>{definition.name}</strong><small>Zone {zone.index + 1}</small></div></div>
    {widget.source !== "image" && <div className="touch-inspector-preview"><TouchWidgetFace zone={zone} face={face} /></div>}
    <div role="tablist" aria-label="Widget settings" className="touch-inspector-tabs">
      {["Content", "Appearance", "Touch"].map(t => <button id={`${id}-${t}`} key={t} role="tab" aria-selected={tab === t} aria-controls={`${id}-panel`} tabIndex={tab === t ? 0 : -1} onKeyDown={event => {
        const tabs = ["Content", "Appearance", "Touch"];
        const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!direction && event.key !== "Home" && event.key !== "End") return;
        event.preventDefault();
        const next = event.key === "Home" ? 0 : event.key === "End" ? 2 : (tabs.indexOf(t) + direction + 3) % 3;
        setTab(tabs[next]);
        document.getElementById(`${id}-${tabs[next]}`)?.focus();
      }} onClick={() => setTab(t)}>{t}</button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="touch-inspector-fields">
      {tab === "Content" && <>
        <label>Widget<select value={definition.id} onChange={e => { const w = TOUCH_WIDGETS.find(w => w.id === e.target.value)!; onChange(selectTouchWidget(zone, w.sources[0].id)); }}>{TOUCH_WIDGETS.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        {definition.id !== "text" && definition.id !== "image" && <label>Source<select value={widget.source} onChange={e => onChange(selectTouchWidget(zone, e.target.value))}>{definition.sources.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <label>Label<input maxLength={40} value={zone.label} onChange={e => onChange({ label: e.target.value })} /></label>
        {definition.id === "text" && <label>Message<input value={zone.valueText} maxLength={40} onChange={e => onChange({ ...independentTouchPatch(zone), widget: { ...widget, source: "text" }, valueText: e.target.value })} /></label>}
        {definition.id === "image" && mediaControls}
        {definition.id === "battery" && <p>Charge updates every 30 seconds. A missing reading displays “Unavailable”.</p>}
        {!zone.widget && <p>This saved zone follows its existing action. Choosing a widget separates the content from the tap action.</p>}
      </>}
      {tab === "Appearance" && <>
        {definition.id !== "image" && <fieldset><legend>Display style</legend><div className="touch-style-options">{["card", ...(supportsArt(widget.source) ? ["cover"] : []), "minimal", ...(supportsLevel(widget.source) ? ["bar"] : [])].map(style => <button key={style} aria-pressed={widget.style === style} onClick={() => setWidget({ style: style as typeof widget.style })}><span className={`touch-style-sample touch-style-${style}`} /><span>{style === "bar" ? "Level bar" : style === "cover" ? "Full cover" : style === "card" ? "Card" : "Minimal"}</span></button>)}</div></fieldset>}
        <fieldset><legend>Accent color</legend><div className="touch-color-options">{["#35C98B", "#56B9F2", "#8B5CF6", "#F4B860", "#F16B79", "#FFFFFF"].map(color => <button key={color} aria-label={`Accent ${color}`} aria-pressed={zone.accentColor.toUpperCase() === color} style={{ backgroundColor: color }} onClick={() => onChange({ accentColor: color })} />)}<input type="color" aria-label="Custom accent color" value={zone.accentColor} onChange={e => onChange({ accentColor: e.target.value })} /></div></fieldset>
      </>}
      {tab === "Touch" && <><p>Choose what happens when you tap this zone. Its displayed content stays the same.</p>{tapControls}
        {zone.tapActionId !== "none" && !zone.tapActionId.startsWith("battery.") && <button className="touch-studio-back" onClick={() => onChange({ ...independentTouchPatch(zone), tapActionId: "none", tapActionParam: "" })}>Clear tap action</button>}
      </>}
    </div>
  </div>;
}
