import type { BatteryReading } from "../types/deckforge";

export function batteryLabel(reading?: BatteryReading): string {
  if (reading?.percent != null && Number.isFinite(reading.percent) && reading.percent >= 0 && reading.percent <= 100) {
    return `${reading.percent}%${reading.charging ? " charging" : ""}`;
  }
  return reading?.charging ? "Charging" : "Unavailable";
}
