const keys = ["deckforge-media-library-v1", "deckforge.pageTemplates.v1"];
export function captureBackupPreferences(): Record<string, string> {
  return Object.fromEntries(keys.map(key => [key, localStorage.getItem(key) ?? (key.includes("Templates") ? "[]" : '{"favorites":[],"recent":[]}')]));
}
export function remapBackupPreferences(ui: Record<string, string>, mediaIds: Record<string, string>, profileIds: Record<string, string> = {}, macroIds: Record<string, string> = {}): Record<string, string> {
  const remapAction = (action: unknown, param: unknown) => {
    if (typeof param !== "string") return param;
    const ids = action === "profile.switch" ? profileIds : action === "macro.run" ? macroIds : {};
    return ids[param] ?? Object.entries(ids).find(([key]) => key.toLowerCase() === param.toLowerCase())?.[1] ?? param;
  };
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      const next = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "mediaId" && typeof item === "string" ? mediaIds[item] ?? item : walk(item)]));
      for (const [action, param] of [["actionId", "actionParam"], ["tapActionId", "tapActionParam"], ["cwAction", "cwParam"], ["ccwAction", "ccwParam"], ["pushAction", "pushParam"]]) {
        if (param in next) next[param] = remapAction(next[action], next[param]);
      }
      return next;
    }
    return value;
  };
  return Object.fromEntries(Object.entries(ui).filter(([key]) => keys.includes(key)).map(([key, raw]) => {
    const value = JSON.parse(raw);
    if (key === "deckforge-media-library-v1") {
      const remap = (items: unknown) => Array.isArray(items) ? items.filter((id): id is string => typeof id === "string").map(id => mediaIds[id] ?? id) : [];
      return [key, JSON.stringify({ favorites: remap(value.favorites), recent: remap(value.recent) })];
    }
    return [key, JSON.stringify(walk(value))];
  }));
}
