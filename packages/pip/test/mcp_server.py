"""A tiny MCP server for the tests."""
import json
import sys

for line in sys.stdin:
    message = json.loads(line)
    if "id" in message:
        text = f"result of {message.get('params', {}).get('name')}"
        print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": {"content": [{"type": "text", "text": text}]}}), flush=True)
