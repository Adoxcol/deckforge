import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source = await readFile(new URL("../src/lib/shareFiles.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { placeBackup, placeImportedProfile } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const profiles = [
  { id: "a", name: "Streaming", pages: [{ id: "page1", name: "Home", stripMedia: { mediaId: "restored-media" },
    keys: [{ actionId: "profile.switch", actionParam: "b", media: { mediaId: "restored-media", speed: 1.5 } }],
    touchZones: [{ tapActionId: "macro.run", tapActionParam: "My macro" }],
    encoders: [{ cwAction: "profile.switch", cwParam: "Gaming", ccwAction: "macro.run", ccwParam: "m", pushAction: "profile.switch", pushParam: "a" }] }] },
  { id: "b", name: "Gaming", pages: [] },
];
const macros = [{ id: "m", name: "My macro", steps: [{ stepType: "SwitchProfile", parameter: "Streaming" }, { stepType: "Shortcut", parameter: "Ctrl+C" }] }];

test("backup copies remap cross-profile and macro references across every control", () => {
  const before = structuredClone({ profiles, macros });
  const placed = placeBackup(profiles, macros, profiles, macros);
  const page = placed.profiles[0].pages[0];
  assert.equal(page.keys[0].actionParam, placed.profiles[1].id);
  assert.equal(page.touchZones[0].tapActionParam, placed.macros[0].id);
  assert.equal(page.encoders[0].cwParam, placed.profiles[1].id);
  assert.equal(page.encoders[0].ccwParam, placed.macros[0].id);
  assert.equal(page.encoders[0].pushParam, placed.profiles[0].id);
  assert.equal(placed.macros[0].steps[0].parameter, placed.profiles[0].id);
  assert.equal(placed.macros[0].steps[1].parameter, "Ctrl+C");
  assert.deepEqual(page.keys[0].media, profiles[0].pages[0].keys[0].media);
  assert.deepEqual(page.stripMedia, profiles[0].pages[0].stripMedia);
  assert.deepEqual({ profiles, macros }, before);
});

test("repeated restores allocate unique IDs and names without replacing existing data", () => {
  const first = placeBackup(profiles, macros, profiles, macros);
  const existing = [...profiles, ...first.profiles];
  const second = placeBackup(profiles, macros, existing, [...macros, ...first.macros]);
  assert.equal(new Set([...existing, ...second.profiles].map(p => p.id)).size, 6);
  assert.equal(new Set([...existing, ...second.profiles].map(p => p.name)).size, 6);
  assert.notEqual(first.macros[0].id, second.macros[0].id);
});

test("portable profile macros switch to the newly imported profile", () => {
  const original = { id: "source", name: "Stream", pages: [{ id: "home", name: "Home",
    keys: [{ actionId: "macro.run", actionParam: "return" }], touchZones: [], encoders: [], stripMedia: { mediaId: "image" } }] };
  const macro = { id: "return", name: "Return", steps: [{ stepType: "SwitchProfile", parameter: "source" }] };
  const placed = placeImportedProfile({ profile: original, macros: [macro], appRules: [] }, [], []);
  assert.equal(placed.macros[0].steps[0].parameter, placed.profile.id);
  assert.equal(placed.profile.pages[0].keys[0].actionParam, "return");
  assert.deepEqual(placed.profile.pages[0].stripMedia, original.pages[0].stripMedia);
  const collision = placeImportedProfile({ profile: original, macros: [macro], appRules: [] }, [], [macro]);
  assert.notEqual(collision.macros[1].id, macro.id);
  assert.equal(collision.profile.pages[0].keys[0].actionParam, collision.macros[1].id);
});


test("complete backup placement exposes profile mapping for app rules and startup", () => {
  const placed = placeBackup(profiles, macros, profiles, macros);
  assert.equal(placed.profileMap.get("a"), placed.profiles[0].id);
  assert.equal(placed.profileMap.get("b"), placed.profiles[1].id);
  assert.notEqual(placed.profileMap.get("a"), "a");
});

const prefsSource = await readFile(new URL("../src/lib/backupPreferences.ts", import.meta.url), "utf8");
const prefsJs = ts.transpileModule(prefsSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { remapBackupPreferences } = await import(`data:text/javascript;base64,${Buffer.from(prefsJs).toString("base64")}`);
test("restored favorites and templates refer to newly imported media without rewriting titles", () => {
  const original = {
    "deckforge-media-library-v1": JSON.stringify({ favorites: ["old", "other"], recent: ["old"] }),
    "deckforge.pageTemplates.v1": JSON.stringify([{ name: "old", page: { keys: [{ media: { mediaId: "old" } }], stripMedia: { mediaId: "old" } } }]),
    "unrelated": "keep out",
  };
  const restored = remapBackupPreferences(original, { old: "new" });
  assert.deepEqual(JSON.parse(restored["deckforge-media-library-v1"]), { favorites: ["new", "other"], recent: ["new"] });
  const template = JSON.parse(restored["deckforge.pageTemplates.v1"])[0];
  assert.equal(template.name, "old");
  assert.equal(template.page.keys[0].media.mediaId, "new");
  assert.equal(template.page.stripMedia.mediaId, "new");
  assert.equal(restored.unrelated, undefined);
  assert.equal(JSON.parse(original["deckforge-media-library-v1"]).favorites[0], "old");
});

test("custom templates preserve restored profile and macro destinations on every control", () => {
  const page = { keys: [{ actionId: "profile.switch", actionParam: "work", hold: { actionId: "macro.run", actionParam: "My macro" } }], encoders: [{ pushAction: "macro.run", pushParam: "m" }] };
  const output = remapBackupPreferences({ "deckforge.pageTemplates.v1": JSON.stringify([{ page }]) }, {}, { work: "new-work" }, { m: "new-m", "My macro": "new-m" });
  const restored = JSON.parse(output["deckforge.pageTemplates.v1"])[0].page;
  assert.equal(restored.keys[0].actionParam, "new-work");
  assert.equal(restored.keys[0].hold.actionParam, "new-m");
  assert.equal(restored.encoders[0].pushParam, "new-m");
});
