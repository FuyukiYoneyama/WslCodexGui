import { useMemo, useState } from "react";
import { ElicitationParamsSchema, elicitationResponse, elicitationValidator, type ElicitationAction } from "./mcpElicitation";
import type { ServerRequest } from "./types";

export function McpElicitationDialog({ request, busy, queued, onAnswer }: {
  request: ServerRequest;
  busy: boolean;
  queued: number;
  onAnswer: (result: ReturnType<typeof elicitationResponse>) => Promise<void>;
}) {
  const parsed = ElicitationParamsSchema.safeParse(request.params);
  const p = parsed.success ? parsed.data : null;
  const form = p && ["form", "openai/form", "openaiForm"].includes(p.mode);
  const [content, setContent] = useState<Record<string, unknown>>({});
  const [raw, setRaw] = useState("{}");
  const [error, setError] = useState<string | null>(null);
  const validation = useMemo(() => {
    if (!form) return null;
    try { return { validator: elicitationValidator(p.requestedSchema), error: null }; }
    catch (e) { return { validator: null, error: `この入力形式には対応できません: ${String(e)}` }; }
  }, [form, p?.requestedSchema]);
  const schema = p?.requestedSchema as { properties?: Record<string, { type?: string; title?: string; description?: string; enum?: unknown[] }>; required?: string[] } | undefined;
  const fields = schema?.properties ? Object.entries(schema.properties) : [];
  const simple = fields.every(([, field]) => field && ["string", "boolean", "number", "integer"].includes(field.type ?? ""));
  const answer = async (action: ElicitationAction) => {
    setError(null);
    let value: unknown = null;
    if (action === "accept" && form) {
      try {
        value = simple ? content : JSON.parse(raw);
        const checked = validation?.validator?.safeParse(value);
        if (!checked?.success) {
          setError(checked ? checked.error.issues.map(i => `${i.path.join(".") || "入力"}: ${i.message}`).join("\n") : "入力形式を確認できません");
          return;
        }
        // Send exactly what the user entered, without schema defaults/coercion.
      } catch (e) { setError(`入力を確認してください: ${String(e)}`); return; }
    }
    await onAnswer(elicitationResponse(action, value));
  };
  return <div className="modal-backdrop"><div className="modal mcp-elicitation" role="dialog" aria-modal="true" aria-labelledby="mcp-elicitation-title">
    <h3 id="mcp-elicitation-title">MCPツールが確認を求めています</h3>
    <p>接続先: {p?.serverName ?? "不明"}</p>
    <p className="reason">{p?.message ?? p?.description ?? "要求の内容を確認できません。拒否またはキャンセルしてください。"}</p>
    {p?.title && <p>{p.title}</p>}
    {form && simple && fields.map(([name, field]) => <label className="elicitation-field" key={name}>
      <span>{field.title ?? name}{schema?.required?.includes(name) ? "（必須）" : ""}</span>
      {field.description && <small>{field.description}</small>}
      {field.enum ? <select value={name in content ? JSON.stringify(content[name]) : ""} onChange={e => setContent(prev => { const next = { ...prev }; if (e.target.value) next[name] = JSON.parse(e.target.value); else delete next[name]; return next; })}>
        <option value="">選択してください</option>{field.enum.map((v, i) => <option key={i} value={JSON.stringify(v)}>{String(v)}</option>)}
      </select> : field.type === "boolean" ? <select value={name in content ? String(content[name]) : ""} onChange={e => setContent(prev => { const next = { ...prev }; if (e.target.value) next[name] = e.target.value === "true"; else delete next[name]; return next; })}>
        <option value="">選択してください</option><option value="true">はい</option><option value="false">いいえ</option>
      </select> : <input type={field.type === "string" ? "text" : "number"} step={field.type === "integer" ? "1" : "any"} value={String(content[name] ?? "")} onChange={e => setContent(prev => { const next = { ...prev }; if (e.target.value === "" && field.type !== "string") delete next[name]; else next[name] = field.type === "string" ? e.target.value : Number(e.target.value); return next; })} />}
    </label>)}
    {form && !simple && <label className="elicitation-field">回答（JSON）<textarea rows={8} value={raw} onChange={e => setRaw(e.target.value)} /></label>}
    {form && <details><summary>要求された入力形式</summary><pre>{JSON.stringify(p?.requestedSchema, null, 2)}</pre></details>}
    {p?.mode === "url" && <><p>確認先URL（内容を確認してブラウザーで開いてください）</p><pre>{p.url}</pre><p>ブラウザーで手続きを完了した場合のみ「許可」を押してください。</p></>}
    {p?.mode === "openai/userVerification" && <p>本人確認はこのGUIでは実行できません。対応クライアントで確認してください。</p>}
    {(error || validation?.error) && <p role="alert" className="reason">{error ?? validation?.error}</p>}
    <div className="decisions">
      <button disabled={busy || !p || !!validation?.error || p.mode === "openai/userVerification" || (p.mode === "url" && !p.url)} onClick={() => void answer("accept")}>許可</button>
      <button disabled={busy} onClick={() => void answer("decline")}>拒否</button>
      <button disabled={busy} onClick={() => void answer("cancel")}>キャンセル</button>
    </div>
    {queued > 0 && <p>他に{queued}件の確認待ちがあります</p>}
  </div></div>;
}
