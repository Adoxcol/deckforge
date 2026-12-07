import { batteryLabel } from "../lib/battery";
import { appAudioLook } from "../lib/appAudio";
import React from "react";
import type { DeckFaceState, TouchWidgetConfig } from "../types/deckforge";

/** What a key shows while the PC reports a live value (volume, mic, track). */
export type LiveLook = { title: string; icon: string; level: number | null; muted: boolean };

export function liveKeyLook(actionId: string, title: string, icon: string, face: DeckFaceState | null, param = ""): LiveLook {
  const still = { title, icon, level: null, muted: false };
  if (actionId.startsWith("audio.app_")) return { ...appAudioLook(param, face), icon };
  if (actionId.startsWith("timer.")) {
    try {
      const config = JSON.parse(param);
      const timer = face?.timers?.[config.id];
      const label = timer?.label ?? `${String(Math.floor(config.seconds / 60)).padStart(2, "0")}:${String(config.seconds % 60).padStart(2, "0")}`;
      return { ...still, title: label, icon: timer?.phase === "Done" ? "Check" : timer && !timer.running ? "Pause" : "Clock" };
    } catch { return { ...still, title: "Set timer" }; }
  }
  if (!face) return still;
  if (actionId === "sys.cpu" && face.cpuPercent != null) {
    return { title: `CPU ${face.cpuPercent}%`, icon, level: face.cpuPercent, muted: false };
  }
  if (actionId === "sys.ram" && face.ramPercent != null) {
    return { title: `RAM ${face.ramPercent}%`, icon, level: face.ramPercent, muted: false };
  }
  if (actionId === "sys.clock" && face.clock) {
    return { title: face.clock, icon, level: null, muted: false };
  }
  if ((actionId === "media.play_pause" || actionId === "media.now_playing") && (face.mediaPlaying != null || face.mediaTitle.trim())) {
    const track = face.mediaTitle.trim() || (face.mediaPlaying ? "Playing" : "Paused");
    return { title: track, icon: face.mediaPlaying ? "Pause" : "Play", level: null, muted: false };
  }
  if (actionId === "audio.mute_mic" && face.micMuted != null) {
    return face.micMuted
      ? { title: "Muted", icon: "MicOff", level: null, muted: true }
      : { title: "Mic Live", icon: "Mic", level: null, muted: false };
  }
  if (
    (actionId === "audio.volume_up" || actionId === "audio.volume_down" || actionId === "audio.volume_mute") &&
    face.volumePercent != null
  ) {
    return {
      title: face.speakerMuted ? "Muted" : `${face.volumePercent}%`,
      icon,
      level: face.volumePercent,
      muted: face.speakerMuted === true,
    };
  }
  return still;
}

export function LevelMeter({ percent, accent, muted }: { percent: number; accent: string; muted: boolean }) {
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * 8);
  return (
    <span className="flex w-full gap-0.5 px-1">
      {Array.from({ length: 8 }, (_, index) => (
        <span
          key={index}
          className="h-1 flex-1 rounded-full transition-colors duration-150"
          style={{ background: index < filled && !muted ? accent : "rgba(255, 255, 255, 0.1)" }}
        />
      ))}
    </span>
  );
}

export function liveZoneValue(actionId: string, value: string, face: DeckFaceState | null, param = "", widget?: TouchWidgetConfig | null) {
  if (widget) { actionId = widget.source; param = widget.param ?? ""; }
  if (actionId === "text" || actionId === "image") return value;
  if (actionId === "sys.cpu") return face?.cpuPercent != null ? `${face.cpuPercent}%` : "Unavailable";
  if (actionId === "sys.ram") return face?.ramPercent != null ? `${face.ramPercent}%` : "Unavailable";
  if (actionId === "sys.clock") return face?.clock || "Unavailable";
  if (actionId === "battery.mouse") return batteryLabel(face?.batteries?.mouse);
  if (actionId === "battery.headset") return batteryLabel(face?.batteries?.headset);
  if (actionId.startsWith("audio.app_")) return appAudioLook(param, face).title;
  if (!face) return widget ? "Unavailable" : value;
  if ((actionId === "media.play_pause" || actionId === "media.now_playing") && face.mediaPlaying != null) {
    return face.mediaPlaying ? face.mediaTitle || "Playing" : "Paused";
  }
  if (actionId === "audio.mute_mic" && face.micMuted != null) {
    return face.micMuted ? "Muted" : "Live";
  }
  if (
    (actionId === "audio.volume_up" || actionId === "audio.volume_down" || actionId === "audio.volume_mute") &&
    face.volumePercent != null
  ) {
    return face.speakerMuted ? `${face.volumePercent}% muted` : `${face.volumePercent}%`;
  }
  return widget && actionId !== "text" && actionId !== "image" ? "Unavailable" : value;
}
