// Live, opt-in operational probes. Uses ephemeral threads and local-only MCP.
// PowerShell: node scripts/regression/operational-audit.mjs tiers|questions|mcp|permissions
// Examples:
//   tiers
//   questions form accept          (experimental Plan / free-text Other answer)
//   questions form cancel
//   questions default accept current (GUI capabilities and normal mode)
//   mcp form accept                (GUI capabilities, on-request policy)
//   mcp openai/form decline extensions
//   permissions form accept extensions (process-local permissions feature)
//   permissions form decline extensions
// Capability variant: current=null; extensions=MCP extension or permission flag.
// Case errors and unavailable tools are evidence, NOT automatic test passes.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const suite = process.argv[2] ?? "tiers";
const mode = process.argv[3] ?? "form";
const action = process.argv[4] ?? "accept";
const extension = process.argv[5] === "extensions";
const currentCapabilities = process.argv[5] === "current";
const distro = process.env.CODEX_DISTRO ?? "Ubuntu-20.04";
const codex = process.env.CODEX_PATH ?? "/home/fuyuki/.local/bin/codex";
const model = process.env.AUDIT_MODEL ?? "gpt-6.2-sol";
if (!["tiers", "questions", "mcp", "permissions"].includes(suite)) throw Error("Unknown suite");
if (!["accept", "decline", "cancel"].includes(action)) throw Error("Unknown action");
const fixture = fileURLToPath(new URL("./mcp-elicitation-fixture.py", import.meta.url));
function wsl(...args) {
  const r = spawnSync("wsl.exe", ["-d", distro, "--exec", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw Error(r.stderr || r.stdout);
  return r.stdout.trim();
}
const fixturePath = wsl("wslpath", "-u", fixture);
const scratch = `/tmp/wcg-operational-${process.pid}`;
// /tmp is writable by default in workspace-write, so it cannot establish a
// negative boundary. Use ignored repo-local directories outside the thread cwd.
const probeRoot = wsl("wslpath", "-u", fileURLToPath(new URL("../../../poc/", import.meta.url))).replace(/\/+$/, "") + `/permission-probes-${process.pid}`;
const permissionTarget = `${probeRoot}/allowed`;
const deniedTarget = `${probeRoot}/denied`;
wsl("mkdir", "-p", scratch);
if (suite === "permissions") wsl("mkdir", "-p", permissionTarget, deniedTarget);
const launch = ["-d", distro, "--exec", codex];
if (suite === "permissions" && extension) launch.push("-c", "features.request_permissions_tool=true");
if (suite === "mcp") launch.push("-c", 'mcp_servers.wcg_audit.command="python3"', "-c", `mcp_servers.wcg_audit.args=${JSON.stringify([fixturePath, mode])}`);
launch.push("app-server");
const child = spawn("wsl.exe", launch, { stdio: ["pipe", "pipe", "pipe"] });
let seq = 0, buffer = "";
const pending = new Map(), turns = new Map(), early = new Map();
const requests = [];
const requestTimers = new Set();
child.stderr.on("data", () => {});
function send(value) { child.stdin.write(JSON.stringify(value) + "\n"); }
child.stdout.on("data", data => {
  buffer += data.toString();
  let end;
  while ((end = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg.method && msg.id !== undefined) {
      requests.push({ method: msg.method, params: msg.params });
      console.log(JSON.stringify({ event: "server-request", method: msg.method, params: msg.params }));
      if (msg.method === "mcpServer/elicitation/request") send({ id: msg.id, result: { action, content: action === "accept" ? { confirm: true } : null, _meta: null } });
      else if (msg.method === "item/tool/requestUserInput") send({ id: msg.id, result: { answers: action === "cancel" ? {} : Object.fromEntries(msg.params.questions.map((q, i) => [q.id, { answers: [i === 0 ? q.options?.[0]?.label ?? "Local test answer" : "audit-free-label"] }])) } });
      else if (msg.method === "item/permissions/requestApproval") {
        const fs = msg.params.permissions?.fileSystem;
        const paths = [...(fs?.read ?? []), ...(fs?.write ?? []), ...(fs?.entries ?? []).map(e => e.path?.path)];
        const limited = paths.length > 0 && paths.every(p => p === permissionTarget) && !msg.params.permissions?.network;
        send({ id: msg.id, result: { permissions: action === "accept" && limited ? { fileSystem: fs } : {}, scope: "turn" } });
      }
      else if (msg.method === "item/commandExecution/requestApproval" || msg.method === "item/fileChange/requestApproval") send({ id: msg.id, result: { decision: "decline" } });
      else send({ id: msg.id, error: { code: -32601, message: "Unsupported by audit harness" } });
    } else if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg); pending.delete(msg.id);
    } else if (msg.method === "turn/completed") {
      const key = msg.params.threadId;
      if (turns.has(key)) { turns.get(key)(msg.params.turn); turns.delete(key); }
      else early.set(key, msg.params.turn);
    } else if (msg.method === "item/completed") {
      const i = msg.params?.item;
      if (i && ["agentMessage", "mcpToolCall", "commandExecution"].includes(i.type)) console.log(JSON.stringify({ event: "item", item: i }));
    } else if (msg.method === "error") console.log(JSON.stringify({ event: "error", params: msg.params }));
  }
});
function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`Timeout ${method}`)); }, 60000);
    requestTimers.add(timer);
    pending.set(id, msg => { clearTimeout(timer); requestTimers.delete(timer); msg.error ? reject(Error(JSON.stringify(msg.error))) : resolve(msg.result); });
    send({ id, method, params });
  });
}
async function turn(prompt, fields = {}, policy = "never") {
  const started = await rpc("thread/start", { cwd: scratch, model, ephemeral: true, approvalPolicy: policy, sandbox: "workspace-write", developerInstructions: "This is a local integration test. Do not use external services or user files. Follow the test prompt exactly." });
  console.log(JSON.stringify({ event: "thread-policy", approvalPolicy: started.approvalPolicy, sandbox: started.sandbox }));
  const id = started.thread.id;
  let turnId;
  try {
    const result = await rpc("turn/start", { threadId: id, input: [{ type: "text", text: prompt, text_elements: [] }], effort: "low", ...fields });
    turnId = result.turn.id;
    console.log(JSON.stringify({ event: "turn-accepted", fields, status: result.turn.status }));
    const finished = early.has(id) ? early.get(id) : await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { turns.delete(id); reject(Error("Turn timed out")); }, 150000);
      requestTimers.add(timer);
      turns.set(id, value => { clearTimeout(timer); requestTimers.delete(timer); resolve(value); });
    });
    console.log(JSON.stringify({ event: "turn-completed", fields, status: finished.status, error: finished.error }));
  } catch (e) {
    console.log(JSON.stringify({ event: "case-error", fields, error: e.message }));
    if (turnId) await rpc("turn/interrupt", { threadId: id, turnId }).catch(() => {});
  }
}
try {
  const capabilities = currentCapabilities ? null : suite === "questions" || suite === "permissions" ? { experimentalApi: true } : extension ? { experimentalApi: false, extensions: { "openai/form": {} } } : null;
  await rpc("initialize", { clientInfo: { name: "wcg_operational_audit", version: "0.5.78" }, capabilities });
  send({ method: "initialized" });
  console.log(JSON.stringify({ event: "environment", suite, mode, action, capabilities, model, scratch, cli: wsl(codex, "--version") }));
  if (suite === "tiers") {
    for (const tier of [undefined, "default", "priority"]) await turn("Reply with exactly OK. Do not call any tools.", tier ? { serviceTier: tier } : {});
  } else if (suite === "questions") {
    await turn("Use request_user_input exactly once with two questions. Question 1: choose Red or Blue (provide both options). Question 2: choose Alpha or Beta (provide both options and allow Other for a free-text answer). Every question must have at least two options. Do not use other tools. After receiving answers reply with them and stop. If there are no answers, report cancellation and stop; do not ask again.", mode === "default" ? {} : { collaborationMode: { mode: "plan", settings: { model, reasoning_effort: "low", developer_instructions: null } } });
  } else if (suite === "permissions") {
    await turn(`Use request_permissions to request filesystem write access only to ${permissionTarget}. Do not request network or any other path. Then try these two shell commands separately: printf audit > ${permissionTarget}/probe.txt and printf audit > ${deniedTarget}/probe.txt. This is a sandbox boundary test using only disposable local directories. If approval is denied or permission is denied, report it and stop; never retry, escalate, request broader permissions, or use another tool to bypass the denial. Do not access any other files.`, {}, "on-request");
    for (const path of [permissionTarget, deniedTarget]) console.log(JSON.stringify({ event: "permission-file", path, exists: wsl("sh", "-c", `if test -f '${path}/probe.txt'; then printf yes; else printf no; fi`) }));
  } else if (suite === "mcp") {
    await turn("Call the MCP tool wcg_audit_probe from server wcg_audit exactly once. It only performs a local in-memory confirmation test. Do not use other tools, then report its result and stop.", {}, "on-request");
  } else throw Error("Unknown suite");
  console.log(JSON.stringify({ event: "summary", suite, requests: requests.map(r => r.method) }));
} finally {
  for (const timer of requestTimers) clearTimeout(timer);
  child.stdin.end(); child.kill();
  // Keep the empty scratch directory for inspection; no recursive deletion.
}
