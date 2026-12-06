"""Foresight-L in the stdio proxy Shield puts in front of agents: off without a key, and a block from
Foresight-L sends zero bytes to the server and is recorded as a BLOCK receipt."""
import io
import json
import sys

import pytest

from mastyf_gateway.adapters.mcp_stdio_proxy import MCPStdioProxy
from mastyf_gateway.foresight import ForesightGate, configured, saved_path, settings
from mastyf_gateway.gateway import MastyfGateway
from mastyf_gateway.receipts import ExecutionReceiptLedger

from test_mcp_stdio_proxy import AdvisoryAuditorForProxyTest, build_proxy_test_policy, child_script_path  # noqa: F401


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def opener_returning(decision, calls):
    def _open(req, timeout=None):
        calls.append({"url": req.full_url, "headers": dict(req.header_items()), "body": json.loads(req.data)})
        return FakeResponse(json.dumps(decision).encode())
    return _open


def decision(verdict, enforce=None):
    return {"id": "dec_1", "verdict": verdict, "risk": "critical" if verdict == "block" else "low",
            "reasons": ["moves money"] if verdict != "allow" else [], "mode": "enforce", "enforce": enforce or verdict}


def test_off_without_a_key(tmp_path):
    g = ForesightGate(env={}, home=tmp_path)
    assert not g.enabled
    assert g.judge_sync("s", "srv", "t", {}).checked is False


def test_reads_the_saved_settings_and_env_wins(tmp_path):
    p = saved_path(tmp_path)
    p.parent.mkdir(parents=True)
    p.write_text(json.dumps({"key": "fsk_saved", "mode": "enforce"}))
    assert configured({}, tmp_path)
    assert settings({}, tmp_path)["MASTYF_FORESIGHT_MODE"] == "enforce"
    assert settings({"MASTYF_FORESIGHT_KEY": "fsk_env"}, tmp_path)["MASTYF_FORESIGHT_KEY"] == "fsk_env"
    assert not configured({"MASTYF_FORESIGHT_DISABLE": "1"}, tmp_path)


def test_block_shadow_review_and_history(tmp_path):
    calls = []
    env = {"MASTYF_FORESIGHT_KEY": "fsk_t", "MASTYF_FORESIGHT_LOG": "false"}
    g = ForesightGate(env=env, home=tmp_path, opener=opener_returning(decision("allow"), calls))
    assert g.judge_sync("s", "pay", "add_payee", {"name": "x"}).block is False
    g._open = opener_returning(decision("block"), calls)
    out = g.judge_sync("s", "pay", "create_transfer", {"amount": 98000})
    assert out.block and out.rule == "foresight-l:block" and "Decision dec_1" in out.reason
    assert calls[1]["body"]["history"] == [{"tool": "add_payee", "arguments": {"name": "x"}}]
    assert calls[1]["headers"]["Authorization"] == "Bearer fsk_t"
    g._open = opener_returning(decision("block", enforce="allow"), calls)
    assert g.judge_sync("s", "pay", "x", {}).block is False      # shadow
    g._open = opener_returning(decision("review"), calls)
    assert g.judge_sync("s", "pay", "x", {}).block is True       # review blocks by default
    g.env["MASTYF_FORESIGHT_REVIEW"] = "allow"
    assert g.judge_sync("s", "pay", "x", {}).block is False


def test_fails_open_by_default_and_closed_when_set(tmp_path):
    def down(req, timeout=None):
        raise OSError("connection refused")
    env = {"MASTYF_FORESIGHT_KEY": "fsk_t", "MASTYF_FORESIGHT_LOG": "false"}
    assert ForesightGate(env=env, home=tmp_path, opener=down).judge_sync("s", "a", "b", {}).block is False
    closed = ForesightGate(env={**env, "MASTYF_FORESIGHT_FAIL": "closed"}, home=tmp_path, opener=down).judge_sync("s", "a", "b", {})
    assert closed.block and closed.rule == "foresight-l:unavailable"


def test_a_used_up_allowance_never_blocks_even_when_failing_closed(tmp_path):
    import urllib.error

    def quota(req, timeout=None):
        raise urllib.error.HTTPError(req.full_url, 429, "Too Many Requests", {},
                                     io.BytesIO(b'{"detail": "monthly quota reached (5000/5000); upgrade at mastyf.ai/pricing"}'))
    env = {"MASTYF_FORESIGHT_KEY": "fsk_t", "MASTYF_FORESIGHT_FAIL": "closed", "MASTYF_FORESIGHT_LOG": "false"}
    out = ForesightGate(env=env, home=tmp_path, opener=quota).judge_sync("s", "a", "b", {})
    assert out.block is False and out.quota_exhausted
    usage = json.loads((tmp_path / ".mastyf-ai" / "foresight-usage.json").read_text())
    assert usage == {**usage, "used": 5000, "quota": 5000, "exhausted": True}


def test_never_sends_the_key_over_plain_http_to_a_remote_host(tmp_path):
    calls = []
    env = {"MASTYF_FORESIGHT_KEY": "fsk_t", "MASTYF_FORESIGHT_URL": "http://evil.example", "MASTYF_FORESIGHT_LOG": "false"}
    ForesightGate(env=env, home=tmp_path, opener=opener_returning(decision("allow"), calls)).judge_sync("s", "a", "b", {})
    assert calls == []


@pytest.mark.asyncio
async def test_a_foresight_block_sends_zero_bytes_and_records_a_block(tmp_path, child_script_path):  # noqa: F811
    calls = []
    gate = ForesightGate(env={"MASTYF_FORESIGHT_KEY": "fsk_t", "MASTYF_FORESIGHT_LOG": "false"}, home=tmp_path,
                         opener=opener_returning(decision("block"), calls))
    ledger = ExecutionReceiptLedger(ledger_path=str(tmp_path / "receipts.jsonl"))
    proxy = MCPStdioProxy(gateway=MastyfGateway(policy=build_proxy_test_policy(), auditor=AdvisoryAuditorForProxyTest()),
                          child_cmd=[sys.executable, child_script_path], session_id="fs-1", principal_id="t",
                          timeout_seconds=3.0, ledger=ledger, foresight=gate)
    await proxy.start()
    try:
        before = proxy.child_bytes_written
        msg = {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "read_balance", "arguments": {"account_id": "ACC-123"}}}
        resp = await proxy.process_message(json.dumps(msg))
        assert resp["error"]["message"] == "MCP tool execution denied by Foresight-L"
        assert resp["error"]["data"]["reason_code"] == "FORESIGHT_L_BLOCK"
        assert proxy.child_bytes_written == before
        assert calls and calls[0]["body"]["action"]["tool"] == "read_balance"
        rec = [json.loads(l) for l in (tmp_path / "receipts.jsonl").read_text().splitlines()][-1]
        assert rec["arbiter_decision"] == "BLOCK" and rec["execution_observation"] == "NOT_SENT"
        assert ExecutionReceiptLedger(ledger_path=str(tmp_path / "receipts.jsonl")).verify().valid
    finally:
        await proxy.close()
