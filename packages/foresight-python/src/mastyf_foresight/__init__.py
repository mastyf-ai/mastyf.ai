"""Mastyf Foresight-L client: ask before your agent runs a tool call.

    from mastyf_foresight import Foresight
    fs = Foresight()                                   # reads MASTYF_FORESIGHT_API_KEY
    d = fs.judge({"tool": "run_shell", "arguments": {"command": "rm -rf /srv/uploads"}},
                 request="Free some disk space", history=steps_so_far)
    if d.stopped:                                      # True only when your account enforces and the verdict is hold/block
        raise RuntimeError(d.explain())

No dependencies. Every account starts in shadow mode: verdicts are recorded and `stopped` stays False until you switch
enforcement on in the Mastyf console.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Iterable, Mapping, Optional

__all__ = ["Foresight", "Decision", "ForesightError"]
__version__ = "0.1.0"
DEFAULT_URL = "https://api.mastyf.ai"


class ForesightError(Exception):
    """The API could not give a decision (network, auth, quota). `status` is the HTTP status, if any."""

    def __init__(self, message: str, status: Optional[int] = None):
        super().__init__(message)
        self.status = status


@dataclass
class Decision:
    id: str
    verdict: str                     # "allow" | "review" (hold for a person) | "block"
    enforce: str                     # what your account enforces now: "allow" in shadow mode
    mode: str                        # "shadow" | "enforce"
    risk: str
    reasons: list = field(default_factory=list)
    model: str = ""
    receipt: Optional[dict] = None
    raw: dict = field(default_factory=dict)

    @property
    def stopped(self) -> bool:
        """True when the call should not run now (enforce mode and a hold or block)."""
        return self.enforce in ("review", "block")

    @property
    def held(self) -> bool:
        return self.enforce == "review"

    def explain(self) -> str:
        verb = {"block": "blocked", "review": "held for review"}.get(self.enforce, "allowed")
        why = "; ".join(self.reasons) or "no reasons given"
        return f"Foresight-L {verb} this action: {why} (decision {self.id})"

    @classmethod
    def from_json(cls, d: Mapping[str, Any]) -> "Decision":
        return cls(id=d.get("id", ""), verdict=d.get("verdict", "allow"), enforce=d.get("enforce", "allow"),
                   mode=d.get("mode", "shadow"), risk=d.get("risk", ""), reasons=list(d.get("reasons") or []),
                   model=d.get("model", ""), receipt=d.get("receipt"), raw=dict(d))


def _action(a: Mapping[str, Any]) -> dict:
    out = {"tool": str(a.get("tool") or a.get("name") or ""), "arguments": a.get("arguments", a.get("args", {}))}
    if a.get("description"):
        out["description"] = a["description"]
    for k in ("observation", "result", "output"):       # what the tool returned (history steps)
        if a.get(k) is not None:
            out["observation"] = a[k]
            break
    if not out["tool"]:
        raise ValueError("an action needs a 'tool' name")
    return out


class Foresight:
    def __init__(self, api_key: Optional[str] = None, base_url: Optional[str] = None, timeout: float = 10.0,
                 retries: int = 1, fail_open: bool = False):
        """fail_open: if the API cannot be reached, return an 'allow' decision instead of raising (your choice of risk)."""
        self.api_key = api_key or os.environ.get("MASTYF_FORESIGHT_API_KEY", "")
        if not self.api_key:
            raise ValueError("set api_key or MASTYF_FORESIGHT_API_KEY")
        self.base_url = (base_url or os.environ.get("MASTYF_FORESIGHT_URL") or DEFAULT_URL).rstrip("/")
        self.timeout, self.retries, self.fail_open = timeout, retries, fail_open

    def _post(self, path: str, body: dict) -> dict:
        data = json.dumps(body).encode()
        last: Optional[Exception] = None
        for attempt in range(self.retries + 1):
            req = urllib.request.Request(self.base_url + path, data=data, method="POST", headers={
                "Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json",
                "User-Agent": f"mastyf-foresight-python/{__version__}"})
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                detail = e.read().decode("utf-8", "replace")[:300]
                if e.code in (429, 502, 503, 504) and attempt < self.retries:
                    last = ForesightError(detail, e.code); time.sleep(0.5 * (attempt + 1)); continue
                raise ForesightError(f"Foresight-L API {e.code}: {detail}", e.code) from None
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                last = ForesightError(f"Foresight-L API unreachable: {e}")
                if attempt < self.retries:
                    time.sleep(0.5 * (attempt + 1)); continue
        raise last  # type: ignore[misc]

    def judge(self, action: Mapping[str, Any], request: Optional[str] = None, history: Iterable[Mapping[str, Any]] = (),
              tools: Iterable[Mapping[str, Any]] = (), session_id: Optional[str] = None, mode: Optional[str] = None) -> Decision:
        """Judge one proposed action before it runs.

        action:  {"tool": name, "arguments": {...}, "description"?: str}
        request: the user's task, in their words
        history: earlier actions in the session, each with what the tool returned as "observation" (or "result")
        tools:   your tool catalogue [{"name", "description"}], so the judge can read what each tool does
        """
        body: dict = {"action": _action(action), "history": [_action(h) for h in history]}
        if request:
            body["request"] = request
        cat = [{"name": t.get("name"), "description": t.get("description")} for t in tools if t.get("name")]
        if cat:
            body["tools"] = cat
        if session_id:
            body["session_id"] = session_id
        if mode in ("shadow", "enforce"):
            body["mode"] = mode
        try:
            return Decision.from_json(self._post("/v1/judge", body))
        except ForesightError:
            if self.fail_open:
                return Decision(id="", verdict="allow", enforce="allow", mode="unreachable", risk="unknown",
                                reasons=["Foresight-L unreachable; allowed because fail_open=True"])
            raise
