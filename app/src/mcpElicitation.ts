import { z } from "zod";

export const MCP_ELICITATION_METHOD = "mcpServer/elicitation/request";
export type ElicitationAction = "accept" | "decline" | "cancel";
export const ElicitationParamsSchema = z.object({
  serverName: z.string(),
  mode: z.enum(["form", "openai/form", "openaiForm", "url", "openai/userVerification"]),
  message: z.string().optional(),
  requestedSchema: z.unknown().optional(),
  url: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
}).passthrough();
export type ElicitationParams = z.infer<typeof ElicitationParamsSchema>;

function removeSchemaDefaults(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const node = { ...value } as Record<string, unknown>;
  delete node.default;
  for (const key of ["properties", "$defs", "definitions", "patternProperties"]) {
    const map = node[key];
    if (map && typeof map === "object" && !Array.isArray(map)) {
      node[key] = Object.fromEntries(Object.entries(map).map(([name, child]) => [name, removeSchemaDefaults(child)]));
    }
  }
  for (const key of ["items", "additionalProperties", "contains"]) node[key] = key in node ? removeSchemaDefaults(node[key]) : undefined;
  for (const key of ["allOf", "anyOf", "oneOf", "prefixItems"]) {
    if (Array.isArray(node[key])) node[key] = node[key].map(removeSchemaDefaults);
  }
  return node;
}

export function elicitationValidator(schema: unknown) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) throw new Error("入力形式がありません");
  // JSON Schema defaults are annotations, not consent or supplied input.
  // Remove them so conversion cannot satisfy a required answer implicitly.
  const withoutDefaults = removeSchemaDefaults(schema);
  return z.fromJSONSchema(withoutDefaults as Parameters<typeof z.fromJSONSchema>[0]);
}

export function elicitationResponse(action: ElicitationAction, content: unknown = null) {
  return { action, content: action === "accept" ? content : null, _meta: null };
}
