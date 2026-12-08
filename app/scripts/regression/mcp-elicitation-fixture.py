"""Local-only MCP fixture. Never accesses user files or external services."""
import json
import sys


def send(value):
    print(json.dumps(value), flush=True)


for line in sys.stdin:
    message = json.loads(line)
    method = message.get("method")
    if method == "initialize":
        send({"jsonrpc": "2.0", "id": message["id"], "result": {
            "protocolVersion": message["params"]["protocolVersion"],
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "wcg-local-audit", "version": "1"}}})
    elif method == "tools/list":
        send({"jsonrpc": "2.0", "id": message["id"], "result": {"tools": [{
            "name": "wcg_audit_probe", "description": "Local GUI approval test. No external writes. Call exactly once when asked.",
            "annotations": {"readOnlyHint": True},
            "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}}]}})
    elif method == "tools/call":
        params = {"mode": sys.argv[1], "message": "LOCAL TEST ONLY: approve the in-memory confirmation?",
                  "requestedSchema": {"type": "object", "properties": {"confirm": {"type": "boolean", "title": "Confirm local test"}}, "required": ["confirm"]}}
        send({"jsonrpc": "2.0", "id": "fixture-confirmation", "method": "elicitation/create", "params": params})
        for reply_line in sys.stdin:
            reply = json.loads(reply_line)
            if reply.get("id") == "fixture-confirmation" and "method" not in reply:
                send({"jsonrpc": "2.0", "id": message["id"], "result": {"content": [{"type": "text", "text": json.dumps(reply)}]}})
                break
            if reply.get("method") == "ping":
                send({"jsonrpc": "2.0", "id": reply["id"], "result": {}})
    elif method == "ping":
        send({"jsonrpc": "2.0", "id": message["id"], "result": {}})
    elif method and "id" in message:
        send({"jsonrpc": "2.0", "id": message["id"], "error": {"code": -32601, "message": "Not supported by local fixture"}})
