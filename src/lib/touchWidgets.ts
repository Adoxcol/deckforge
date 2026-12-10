import type { DeckFaceState, TouchWidgetConfig, TouchZoneConfig } from "../types/deckforge";

export const TOUCH_WIDGETS = [
  { id: "battery", name: "Battery", icon: "Battery", description: "Mouse and headset charge", sources: [{ id: "battery.mouse", name: "LAMZU Maya X", label: "LAMZU" }, { id: "battery.headset", name: "Corsair HS80", label: "HEADSET" }] },
  { id: "media", name: "Now playing", icon: "Music", description: "Current track and playback", sources: [{ id: "media.now_playing", name: "Windows media session", label: "NOW PLAYING" }] },
  { id: "audio", name: "Audio", icon: "Volume2", description: "Master volume or microphone", sources: [{ id: "audio.volume_mute", name: "Master volume", label: "VOLUME" }, { id: "audio.mute_mic", name: "Microphone state", label: "MIC" }] },
  { id: "system", name: "System stats", icon: "Cpu", description: "Processor and memory usage", sources: [{ id: "sys.cpu", name: "CPU usage", label: "CPU" }, { id: "sys.ram", name: "Memory usage", label: "MEMORY" }] },
  { id: "clock", name: "Clock", icon: "Clock", description: "Your computer’s local time", sources: [{ id: "sys.clock", name: "Local time · 24 hour", label: "TIME" }] },
  { id: "text", name: "Text", icon: "Type", description: "Your own label and message", sources: [{ id: "text", name: "Custom text", label: "STATUS" }] },
  { id: "image", name: "Image / GIF", icon: "Image", description: "Artwork from your library", sources: [{ id: "image", name: "Media library", label: "" }] },
] as const;

export function touchWidget(zone: TouchZoneConfig): TouchWidgetConfig {
  if (zone.widget) return zone.widget;
  let source = zone.media ? "image" : zone.tapActionId;
  if (source === "media.play_pause") source = "media.now_playing";
  if (source === "audio.volume_up" || source === "audio.volume_down") source = "audio.volume_mute";
  if (!TOUCH_WIDGETS.some(w => w.sources.some(s => s.id === source)) && !source.startsWith("audio.app_")) source = "text";
  return { source, param: zone.tapActionParam ?? "", style: "card" };
}

export function widgetDefinition(zone: TouchZoneConfig) {
  const source = touchWidget(zone).source;
  return TOUCH_WIDGETS.find(w => w.sources.some(s => s.id === source)) ?? TOUCH_WIDGETS[5];
}

/** Preserve a legacy display before editing its formerly coupled tap binding. */
export function independentTouchPatch(zone: TouchZoneConfig): Partial<TouchZoneConfig> {
  return { widget: touchWidget(zone) };
}

export function selectTouchWidget(zone: TouchZoneConfig, source: string): Partial<TouchZoneConfig> {
  const spec = TOUCH_WIDGETS.flatMap(w => [...w.sources]).find(s => s.id === source);
  const old = touchWidget(zone);
  const nextStyle =
    (old.style === "bar" && !supportsLevel(source)) ||
    (old.style === "cover" && !supportsArt(source))
      ? "card"
      : old.style;
  return {
    widget: { source, param: "", style: nextStyle },
    label: spec?.label ?? zone.label,
    valueText: source === "text" ? zone.valueText : source === "image" ? "Add artwork" : "Unavailable",
    ...(source !== "image" ? { media: null } : {}),
    ...(zone.tapActionId.startsWith("battery.") ? { tapActionId: "none", tapActionParam: "" } : {}),
  };
}

export function touchLevel(zone: TouchZoneConfig, face: DeckFaceState | null): number | null {
  if (zone.media) return null;
  switch (touchWidget(zone).source) {
    case "battery.mouse": return face?.batteries?.mouse.percent ?? null;
    case "battery.headset": return face?.batteries?.headset.percent ?? null;
    case "sys.cpu": return face?.cpuPercent ?? null;
    case "sys.ram": return face?.ramPercent ?? null;
    case "audio.volume_mute": return face?.volumePercent ?? null;
    default: return null;
  }
}

export function supportsLevel(source: string) {
  return ["battery.mouse", "battery.headset", "sys.cpu", "sys.ram", "audio.volume_mute"].includes(source);
}

export function supportsArt(source: string) {
  return source === "media.now_playing" || source === "media.play_pause";
}
