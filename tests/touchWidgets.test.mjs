import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function module(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}
const { touchWidget, independentTouchPatch, selectTouchWidget, touchLevel } = await module("../src/lib/touchWidgets.ts");
const { parseProfileFile } = await module("../src/lib/shareFiles.ts");
const legacy = { index: 0, label: "LAMZU", valueText: "Unavailable", tapActionId: "battery.mouse", tapActionParam: "", accentColor: "#35C98B" };

test("legacy zones retain content when tap actions change", () => {
  const changed = { ...legacy, ...independentTouchPatch(legacy), tapActionId: "custom.hotkey", tapActionParam: "Ctrl+C" };
  assert.equal(touchWidget(changed).source, "battery.mouse");
  assert.equal(touchLevel(changed, { batteries: { mouse: { percent: 0, charging: false } } }), 0);
  assert.equal(touchLevel(changed, null), null);
  const staticZone = { ...legacy, tapActionId: "profile.next_page", valueText: "Next page" };
  assert.equal(touchWidget(staticZone).source, "text");
  assert.equal(touchWidget({ ...staticZone, ...independentTouchPatch(staticZone), tapActionId: "media.play_pause" }).source, "text");
});

test("widget selection keeps real tap actions and removes old battery no-ops", () => {
  assert.equal(selectTouchWidget(legacy, "sys.cpu").tapActionId, "none");
  const zone = { ...legacy, tapActionId: "custom.hotkey", tapActionParam: "Ctrl+C", widget: { source: "sys.cpu", style: "bar" }, media: { mediaId: "old" } };
  const changed = { ...zone, ...selectTouchWidget(zone, "sys.clock") };
  assert.equal(changed.tapActionId, "custom.hotkey");
  assert.equal(changed.tapActionParam, "Ctrl+C");
  assert.equal(changed.widget.style, "card");
  assert.equal(changed.media, null);
  assert.equal(selectTouchWidget(zone, "battery.headset").widget.style, "bar");
});

test("profile import preserves independent source, appearance, and tap action", () => {
  const zone = { ...legacy, tapActionId: "audio.mute_mic", widget: { source: "battery.headset", param: "", style: "bar" } };
  const text = JSON.stringify({ kind: "deckforge.profile", version: 1, profile: { id: "p", name: "Test", pages: [{ id: "page", name: "Main", keys: [], touchZones: [zone] }] } });
  const imported = parseProfileFile(text).profile.pages[0].touchZones[0];
  assert.deepEqual(imported.widget, zone.widget);
  assert.equal(imported.tapActionId, "audio.mute_mic");
});
