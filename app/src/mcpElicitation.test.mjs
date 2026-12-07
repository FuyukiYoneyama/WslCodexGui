import assert from "node:assert/strict";
import test from "node:test";
import { elicitationResponse, elicitationValidator, ElicitationParamsSchema } from "./mcpElicitation.ts";

test("MCP approval uses action/content/_meta, never command decision", () => {
  assert.deepEqual(elicitationResponse("accept", { confirm: true }), { action: "accept", content: { confirm: true }, _meta: null });
  for (const action of ["decline", "cancel"]) assert.deepEqual(elicitationResponse(action, { secret: "unused" }), { action, content: null, _meta: null });
});
test("form aliases preserve the server request and nullable turn context", () => {
  for (const mode of ["form", "openai/form", "openaiForm"]) assert.equal(ElicitationParamsSchema.safeParse({ serverName: "drive", mode, threadId: "t", turnId: null, message: "Upload?", requestedSchema: { type: "object", properties: {} } }).success, true);
  assert.equal(ElicitationParamsSchema.safeParse({ mode: "form" }).success, false);
});
test("approval input validates required fields, false booleans, enum and bounds", () => {
  const v = elicitationValidator({ type: "object", properties: { confirm: { type: "boolean" }, name: { type: "string", minLength: 2 }, count: { type: "integer", minimum: 1 }, choice: { type: "string", enum: ["a", "b"] } }, required: ["confirm", "name"] });
  assert.equal(v.safeParse({}).success, false);
  assert.equal(v.safeParse({ confirm: false, name: "ok", count: 1, choice: "a" }).success, true);
  for (const extra of [{ name: "x" }, { count: 0 }, { count: 1.5 }, { choice: "c" }, { confirm: "true" }]) assert.equal(v.safeParse({ confirm: true, name: "ok", ...extra }).success, false);
});
test("unsupported schemas and remote references fail rather than bypass validation", () => {
  assert.throws(() => elicitationValidator(null));
  assert.throws(() => elicitationValidator({ $ref: "https://example.invalid/schema" }));
  assert.throws(() => elicitationValidator({ type: "object", if: {}, then: {} }));
});
test("a server-provided default cannot provide required consent", () => {
  const v = elicitationValidator({ type: "object", properties: { confirm: { type: "boolean", default: true } }, required: ["confirm"] });
  assert.equal(v.safeParse({}).success, false);
  assert.equal(v.safeParse({ confirm: false }).success, true);
});
test("a property named default remains a real input field", () => {
  const v = elicitationValidator({ type: "object", properties: { default: { type: "boolean" } }, required: ["default"] });
  assert.equal(v.safeParse({}).success, false);
  assert.equal(v.safeParse({ default: false }).success, true);
});
