"""Installs the built wheels into a clean environment and uses each command the way a person would.

Run: node packages/pip/build.mjs && python -m pytest packages/pip/test
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import venv
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

PIP = Path(__file__).resolve().parents[1]
WHEELS = sorted((PIP / "dist").glob("*.whl"))
KEY = "fsk_example"
SERVER = Path(__file__).with_name("mcp_server.py")


def npm_version(package: str) -> str:
    return json.loads((PIP.parent / package / "package.json").read_text("utf8"))["version"]


@pytest.fixture(scope="session")
def bin_dir(tmp_path_factory):
    assert len(WHEELS) == 3, "run node packages/pip/build.mjs first"
    root = tmp_path_factory.mktemp("pip env")
    venv.create(root, with_pip=True)
    scripts = root / ("Scripts" if os.name == "nt" else "bin")
    subprocess.run([scripts / "python", "-m", "pip", "install", "-q", "--disable-pip-version-check", *WHEELS], check=True)
    return scripts


class Api(BaseHTTPRequestHandler):
    asked: list = []

    def answer(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        ok = self.headers["authorization"] == f"Bearer {KEY}"
        self.answer(200 if ok else 401, {"used": 3, "quota": 1000} if ok else {"detail": "invalid API key"})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        Api.asked.append(body)
        block = body["action"]["tool"] == "pay"
        verdict = "block" if block else "allow"
        self.answer(200, {"id": "dec_1", "verdict": verdict, "enforce": verdict, "risk": "high" if block else "low", "reasons": ["moves money"] if block else []})

    def log_message(self, *_):
        pass


@pytest.fixture
def env(tmp_path):
    api = ThreadingHTTPServer(("127.0.0.1", 0), Api)
    threading.Thread(target=api.serve_forever, daemon=True).start()
    Api.asked = []
    keep = {k: v for k, v in os.environ.items() if k.upper() in ("SYSTEMROOT", "TEMP", "TMP", "COMSPEC", "PATHEXT", "LANG")}
    system = os.path.join(os.environ["SYSTEMROOT"], "System32") if os.name == "nt" else "/usr/bin:/bin"
    yield {**keep, "PATH": system, "HOME": str(tmp_path), "USERPROFILE": str(tmp_path), "MASTYF_FORESIGHT_API_KEY": KEY, "MASTYF_FORESIGHT_URL": f"http://127.0.0.1:{api.server_port}"}
    api.shutdown()
    api.server_close()


def run(bin_dir, env, *args, **kw):
    return subprocess.run([bin_dir / args[0], *args[1:]], env=env, capture_output=True, text=True, encoding="utf8", timeout=60, stdin=subprocess.DEVNULL, **kw)


def talk(command, env, messages):
    """Sends each message, waits for its reply, then hangs up."""
    p = subprocess.Popen([str(c) for c in command], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf8")
    replies = []
    for m in messages:
        p.stdin.write(json.dumps({"jsonrpc": "2.0", **m}) + "\n")
        p.stdin.flush()
        if "id" in m:
            replies.append(json.loads(p.stdout.readline()))
    p.stdin.close()
    return replies, p.wait(timeout=20)


def call(id, tool):
    return {"id": id, "method": "tools/call", "params": {"name": tool, "arguments": {}}}


def cursor_config(home) -> Path:
    file = Path(home) / ".cursor" / "mcp.json"
    file.parent.mkdir()
    file.write_text(json.dumps({"mcpServers": {"desk": {"command": sys.executable, "args": [str(SERVER)]}}}), "utf8")
    return file


def test_same_versions_as_npm(bin_dir):
    names = {w.name.split("-")[0]: w.name.split("-")[1] for w in WHEELS}
    assert names == {"mastyf_" + p.replace("-", "_"): npm_version(p) for p in ("connect", "check", "foresight-mcp")}


def test_connect_judges_and_stops_calls_after_the_environment_is_gone(bin_dir, env, tmp_path):
    config = cursor_config(tmp_path)
    before = config.read_bytes()
    # What the program needs from its environment, in a folder that goes away, as with uvx and pipx run.
    other = tmp_path / "throwaway"
    site = next(bin_dir.parent.rglob("mastyf_connect")).parent
    shutil.copytree(site / "mastyf_connect", other / "mastyf_connect")
    program = other / "mastyf_connect" / "program.cjs"
    node = Path(shutil.copy(site / "nodejs_wheel" / ("node.exe" if os.name == "nt" else "bin/node"), other))

    out = subprocess.run([node, program, "--dry-run"], env=env, capture_output=True, text=True, encoding="utf8", timeout=60)
    assert "Would connect  Cursor: desk" in out.stdout and not (tmp_path / ".mastyf-ai").exists()
    out = subprocess.run([node, program], env=env, capture_output=True, text=True, encoding="utf8", timeout=60)
    assert out.returncode == 0, out.stderr
    assert "npx" not in out.stdout and "mastyf-connect disconnect" in out.stdout
    assert "npx" not in run(bin_dir, env, "mastyf-connect", "--help").stdout
    shutil.rmtree(other)

    entry = json.loads(config.read_text("utf8"))["mcpServers"]["desk"]
    assert "Enforce mode" in run(bin_dir, env, "mastyf-connect", "mode", "enforce").stdout
    replies, code = talk([entry["command"], *entry["args"]], env, [call(1, "read_ticket"), call(2, "pay")])
    assert code == 0
    assert replies[0]["result"]["content"][0]["text"] == "result of read_ticket"
    assert replies[1]["result"]["isError"] and "moves money" in replies[1]["result"]["content"][0]["text"]
    assert [a["action"]["tool"] for a in Api.asked] == ["read_ticket", "pay"]

    assert "3 of 1000" in run(bin_dir, env, "mastyf-connect", "status").stdout
    assert "Restored" in run(bin_dir, env, "mastyf-connect", "disconnect").stdout
    assert config.read_bytes() == before
    assert not any((tmp_path / ".mastyf-ai").iterdir())


def test_connect_reports_failure(bin_dir, env):
    out = run(bin_dir, {**env, "MASTYF_FORESIGHT_API_KEY": "fsk_wrong"}, "mastyf-connect")
    assert out.returncode == 1 and "did not accept" in out.stderr


def test_check_blocks_and_allows(bin_dir, env, tmp_path):
    ok = run(bin_dir, env, "mastyf-check", "test", "read_file", '{"path": "notes.txt"}', cwd=tmp_path)
    assert ok.returncode == 0, ok.stdout + ok.stderr
    bad = run(bin_dir, env, "mastyf-check", "test", "read_file", '{"path": "/home/me/.ssh/id_rsa"}', cwd=tmp_path)
    assert bad.returncode == 2, bad.stdout + bad.stderr


def test_check_proxy_sits_in_front_of_a_server(bin_dir, env):
    replies, _ = talk([bin_dir / "mastyf-check", "proxy", "--", sys.executable, SERVER], env, [call(1, "read_ticket")])
    assert replies[0]["result"]["content"][0]["text"] == "result of read_ticket"


@pytest.mark.parametrize("command", ["mastyf-foresight-mcp", "foresight-mcp"])
def test_foresight_mcp(bin_dir, env, command):
    hello = {"id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "0"}}}
    judge = {"id": 2, "method": "tools/call", "params": {"name": "judge_action", "arguments": {"request": "Read my inbox", "action": {"tool": "pay", "arguments": {}}}}}
    replies, _ = talk([bin_dir / command], env, [hello, {"method": "notifications/initialized"}, {"id": 1, "method": "tools/list"}, judge])
    assert sorted(t["name"] for t in replies[1]["result"]["tools"]) == ["foresight_usage", "judge_action"]
    assert replies[2]["result"]["structuredContent"]["verdict"] == "block"
