import assert from "node:assert/strict";
import test from "node:test";
import { restoredModel, restoredModelLabel, supportsEffort } from "./modelSelection.ts";

test("fresh settings use the initial preset; an explicit server default survives restart", () => {
  assert.equal(restoredModel(null, "gpt-6.2-sol"), "gpt-6.2-sol");
  assert.equal(restoredModel("", "gpt-6.2-sol"), null);
  assert.equal(restoredModelLabel("", null, "gpt-6.2-sol", "GPT-6.2-Sol"), null);
});
test("catalog capabilities distinguish ultra models, legacy models and unknown catalogs", () => {
  assert.equal(supportsEffort("ultra", ["low", "max", "ultra"]), true);
  assert.equal(supportsEffort("ultra", ["low", "max"]), false);
  assert.equal(supportsEffort(null, []), true);
  assert.equal(supportsEffort("ultra", undefined), true);
  assert.equal(supportsEffort("high", []), false);
});
test("saved models and labels survive; a missing label uses the saved id", () => {
  assert.equal(restoredModel("gpt-6.1-sol", "gpt-6.2-sol"), "gpt-6.1-sol");
  assert.equal(restoredModelLabel("custom", "Custom", "new", "New"), "Custom");
  assert.equal(restoredModelLabel("custom", null, "new", "New"), "custom");
});
