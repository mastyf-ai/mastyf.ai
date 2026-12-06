"""Foresight-L consequence check for the stdio proxy (the one Mastyf Shield puts in front of agents).

Same contract as the Node engine's extension (src/extensions/foresight.ts): off unless a key is set,
either in MASTYF_FORESIGHT_* environment variables or in ~/.mastyf-ai/foresight.json (written by
`mastyf-ai foresight connect` or by the Shield app). After the local policy has allowed a tool call,
it asks the hosted Foresight-L API whether the call should run.

  MASTYF_FORESIGHT_KEY / _URL (https://api.mastyf.ai) / _MODE (shadow|enforce) / _PROFILE (mcp)
  MASTYF_FORESIGHT_REVIEW (block|allow) / _FAIL (open|closed) / _TIMEOUT_MS (1500) / _DISABLE=1
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

MAX_HISTORY = 30
DEFAULT_URL = "https://api.mastyf.ai"


def _home() -> Path:
    return Path(os.environ.get("HOME") or Path.home())


def saved_path(home: Optional[Path] = None) -> Path:
    return (home or _home()) / ".mastyf-ai" / "foresight.json"


def settings(env: Optional[Dict[str, str]] = None, home: Optional[Path] = None) -> Dict[str, str]:
    """Environment first, then the saved file; empty key means off."""
    env = dict(os.environ if env is None else env)
    if env.get("MASTYF_FORESIGHT_DISABLE") in ("1", "true"):
        return {**env, "MASTYF_FORESIGHT_KEY": ""}
    if (env.get("MASTYF_FORESIGHT_KEY") or "").strip():
        return env
    try:
        saved = json.loads(saved_path(home).read_text("utf-8"))
    except (OSError, ValueError):
        return env
    key = saved.get("key") if isinstance(saved, dict) else None
    if not isinstance(key, str) or not key.startswith("fsk_"):
        return env
    out = {**env, "MASTYF_FORESIGHT_KEY": key}
    if saved.get("url") and not env.get("MASTYF_FORESIGHT_URL"):
        out["MASTYF_FORESIGHT_URL"] = saved["url"]
    if saved.get("mode") in ("shadow", "enforce") and not env.get("MASTYF_FORESIGHT_MODE"):
        out["MASTYF_FORESIGHT_MODE"] = saved["mode"]
    return out


def configured(env: Optional[Dict[str, str]] = None, home: Optional[Path] = None) -> bool:
    return bool((settings(env, home).get("MASTYF_FORESIGHT_KEY") or "").strip())


@dataclass
class Outcome:
    checked: bool
    block: bool = False
    rule: str = ""
    reason: str = ""
    decision: Optional[Dict[str, Any]] = None
    failed: bool = False
    quota_exhausted: bool = False


def _get(env: Dict[str, str], name: str, default: str) -> str:
    v = (env.get(name) or "").strip()
    return v or default


class ForesightGate:
    def __init__(self, env: Optional[Dict[str, str]] = None, home: Optional[Path] = None, opener=None):
        self.env = settings(env, home)
        self.home = home or _home()
        self.history: Dict[str, List[Dict[str, Any]]] = {}
        self._open = opener or urllib.request.urlopen

    @property
    def enabled(self) -> bool:
        return bool((self.env.get("MASTYF_FORESIGHT_KEY") or "").strip())

    def _remember(self, session: str, item: Dict[str, Any]) -> None:
        h = self.history.setdefault(session, [])
        h.append(item)
        del h[:-MAX_HISTORY]

    def _log(self, server: str, tool: str, d: Optional[Dict[str, Any]], failed: bool) -> None:
        if self.env.get("MASTYF_FORESIGHT_LOG") == "false":
            return
        try:
            p = self.home / ".mastyf-ai" / "foresight-decisions.jsonl"
            p.parent.mkdir(parents=True, exist_ok=True)
            rec = {"at": datetime.now(timezone.utc).isoformat(), "server": server, "tool": tool, "id": (d or {}).get("id"),
                   "verdict": (d or {}).get("verdict"), "risk": (d or {}).get("risk"), "enforce": (d or {}).get("enforce"),
                   "mode": (d or {}).get("mode"), "failed": failed}
            with open(p, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec) + "\n")
            os.chmod(p, 0o600)
        except OSError:
            pass

    def _note_usage(self, used: int, quota: int, exhausted: bool) -> None:
        """~/.mastyf-ai/foresight-usage.json, shared with the Node engine, so the CLI and Shield can warn."""
        if not (exhausted or (quota and used / quota >= 0.8) or used % 250 == 0):
            return
        try:
            p = self.home / ".mastyf-ai" / "foresight-usage.json"
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps({"used": used, "quota": quota, "exhausted": exhausted,
                                     "at": datetime.now(timezone.utc).isoformat()}) + "\n", "utf-8")
            os.chmod(p, 0o600)
        except OSError:
            pass

    def _post(self, url: str, key: str, body: Dict[str, Any], timeout: float) -> Dict[str, Any]:
        req = urllib.request.Request(f"{url}/v1/judge", data=json.dumps(body).encode("utf-8"), method="POST",
                                     headers={"authorization": f"Bearer {key}", "content-type": "application/json",
                                              "user-agent": "mastyf-gateway"})
        with self._open(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))

    def judge_sync(self, session: str, server: str, tool: str, arguments: Dict[str, Any], description: Optional[str] = None) -> Outcome:
        key = (self.env.get("MASTYF_FORESIGHT_KEY") or "").strip()
        if not key:
            return Outcome(checked=False)
        url = _get(self.env, "MASTYF_FORESIGHT_URL", DEFAULT_URL).rstrip("/")
        mode = "enforce" if _get(self.env, "MASTYF_FORESIGHT_MODE", "shadow") == "enforce" else "shadow"
        review_blocks = _get(self.env, "MASTYF_FORESIGHT_REVIEW", "block") != "allow"
        fail_closed = _get(self.env, "MASTYF_FORESIGHT_FAIL", "open") == "closed"
        try:
            timeout = max(0.1, float(_get(self.env, "MASTYF_FORESIGHT_TIMEOUT_MS", "1500")) / 1000)
        except ValueError:
            timeout = 1.5
        action = {"tool": tool, "arguments": arguments or {}}
        if description:
            action["description"] = description
        body = {"action": action, "history": list(self.history.get(session, [])), "profile": _get(self.env, "MASTYF_FORESIGHT_PROFILE", "mcp"),
                "mode": mode, "session_id": session[:120]}
        try:
            if not re.match(r"^https://", url) and not re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$", url):
                raise ValueError("MASTYF_FORESIGHT_URL must be https (or localhost)")
            d = self._post(url, key, body, timeout)
            if not isinstance(d, dict) or d.get("verdict") not in ("allow", "review", "block"):
                raise ValueError("unexpected reply")
        except urllib.error.HTTPError as e:
            # The month's allowance is used up: never block on that, even when failing closed.
            detail = ""
            try:
                detail = str(json.loads(e.read().decode("utf-8")).get("detail", ""))
            except (ValueError, OSError, AttributeError):
                pass
            if e.code == 429 and "quota" in detail.lower():
                m = re.search(r"\((\d+)/(\d+)\)", detail)
                if m:
                    self._note_usage(int(m.group(1)), int(m.group(2)), True)
                self._log(server, tool, None, True)
                self._remember(session, action)
                return Outcome(checked=True, failed=True, quota_exhausted=True)
            self._log(server, tool, None, True)
            if fail_closed:
                return Outcome(checked=True, block=True, failed=True, rule="foresight-l:unavailable",
                               reason="Foresight-L could not be reached and is set to fail closed")
            self._remember(session, action)
            return Outcome(checked=True, failed=True)
        except (OSError, ValueError, urllib.error.URLError):
            self._log(server, tool, None, True)
            if fail_closed:
                return Outcome(checked=True, block=True, failed=True, rule="foresight-l:unavailable",
                               reason="Foresight-L could not be reached and is set to fail closed")
            self._remember(session, action)
            return Outcome(checked=True, failed=True)
        self._log(server, tool, d, False)
        u = d.get("usage") or {}
        if isinstance(u.get("used"), int) and isinstance(u.get("quota"), int):
            self._note_usage(u["used"], u["quota"], False)
        enforce = d.get("enforce")
        if enforce == "block" or (enforce == "review" and review_blocks):
            why = "; ".join(d.get("reasons") or []) or "likely harmful consequences"
            return Outcome(checked=True, block=True, decision=d, rule=f"foresight-l:{d['verdict']}",
                           reason=f"Foresight-L {d['verdict']} ({d.get('risk')}): {why}. Decision {d.get('id')}")
        self._remember(session, action)
        return Outcome(checked=True, decision=d)

    async def judge(self, session: str, server: str, tool: str, arguments: Dict[str, Any], description: Optional[str] = None) -> Outcome:
        return await asyncio.to_thread(self.judge_sync, session, server, tool, arguments, description)
