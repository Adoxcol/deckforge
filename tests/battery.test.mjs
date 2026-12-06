import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source = await readFile(new URL("../src/lib/battery.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { batteryLabel } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
test("battery labels distinguish empty, charging, zero and unavailable readings", () => {
  assert.equal(batteryLabel(), "Unavailable");
  assert.equal(batteryLabel({ percent: null, charging: false }), "Unavailable");
  assert.equal(batteryLabel({ percent: null, charging: true }), "Charging");
  assert.equal(batteryLabel({ percent: 0, charging: false }), "0%");
  assert.equal(batteryLabel({ percent: 73, charging: true }), "73% charging");
  assert.equal(batteryLabel({ percent: 100, charging: false }), "100%");
  assert.equal(batteryLabel({ percent: 101, charging: false }), "Unavailable");
});
