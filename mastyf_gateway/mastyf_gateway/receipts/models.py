"""
Mastyf Execution Receipt Data Models and Verification Types.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from enum import Enum
from typing import Any, Dict, Optional
from .canonical import canonical_hash, canonical_json

GENESIS_PREVIOUS_HASH = "0" * 64


class ExecutionObservation(str, Enum):
    RESPONSE_RECEIVED = "RESPONSE_RECEIVED"
    SENT_CHILD_NO_RESPONSE = "SENT_CHILD_NO_RESPONSE"
    NOT_SENT = "NOT_SENT"


# Receipt schema versions. Each adds optional fields that are hashed only when the receipt's schema is
# at least that version and the value is present, so older receipts verify unchanged. Byte-compatible
# with the dashboard's TypeScript ledger (src/gateway-ledger/execution-ledger, LEDGER_SCHEMA_V1..V4).
CURRENT_LEDGER_SCHEMA = 4
SCHEMA_V2_IDENTITY_FIELDS = ("server_id", "server_name", "client_name", "command_digest", "child_stdin_bytes")
SCHEMA_V3_TRACE_FIELDS = (
    "workflow_decision", "cbac_latency_ms", "difc_latency_ms", "workflow_latency_ms", "aia_latency_ms",
    "total_latency_ms", "aia_engine", "aia_model", "aia_invariant_violation",
)
SCHEMA_V4_RESPONSE_FIELDS = (
    "response_firewall_decision", "response_firewall_action", "response_firewall_reason", "response_secrets_redacted_count",
)
_WORKFLOW_FIELDS = ("workflow_id", "workflow_state_before", "workflow_transition", "workflow_state_after", "workflow_rule", "execution_certainty")
_LATENCY_FIELDS = ("cbac_latency_ms", "difc_latency_ms", "workflow_latency_ms", "aia_latency_ms", "total_latency_ms")


@dataclass(frozen=True)
class ExecutionReceipt:
    schema: int
    sequence_id: int
    timestamp_utc: str
    request_id: str
    session_id: str
    principal_id: str
    tool_name: str
    arguments_hash: str
    policy_id: str
    policy_hash: str
    cbac_decision: str
    difc_decision: str
    aia_decision: str
    arbiter_decision: str
    backend_execution_count: Optional[int]
    execution_observation: str
    reason_code: str
    previous_receipt_hash: str
    receipt_hash: str = ""
    workflow_id: Optional[str] = None
    workflow_state_before: Optional[str] = None
    workflow_transition: Optional[str] = None
    workflow_state_after: Optional[str] = None
    workflow_rule: Optional[str] = None
    execution_certainty: Optional[str] = "KNOWN"
    # v2: who was called
    server_id: Optional[str] = None
    server_name: Optional[str] = None
    client_name: Optional[str] = None
    command_digest: Optional[str] = None
    child_stdin_bytes: Optional[int] = None
    # v3: how the decision was reached
    workflow_decision: Optional[str] = None
    cbac_latency_ms: Optional[float] = None
    difc_latency_ms: Optional[float] = None
    workflow_latency_ms: Optional[float] = None
    aia_latency_ms: Optional[float] = None
    total_latency_ms: Optional[float] = None
    aia_engine: Optional[str] = None
    aia_model: Optional[str] = None
    aia_invariant_violation: Optional[str] = None
    # v4: what the response firewall did
    response_firewall_decision: Optional[str] = None
    response_firewall_action: Optional[str] = None
    response_firewall_reason: Optional[str] = None
    response_secrets_redacted_count: Optional[int] = None
    # observability join key: stored, never hashed
    trace_id: Optional[str] = None

    def __post_init__(self):
        # Latencies are floats (json 14.0, not 14) so the hash matches the TypeScript ledger.
        for k in _LATENCY_FIELDS:
            v = getattr(self, k)
            if v is not None and not isinstance(v, float):
                object.__setattr__(self, k, float(v))

    def to_canonical_dict(self) -> Dict[str, Any]:
        """The fields the hash covers (excluding receipt_hash and trace_id)."""
        d = asdict(self)
        d.pop("receipt_hash", None)
        d.pop("trace_id", None)
        if self.workflow_id is None:
            for k in _WORKFLOW_FIELDS:
                d.pop(k, None)
        for fields, version in ((SCHEMA_V2_IDENTITY_FIELDS, 2), (SCHEMA_V3_TRACE_FIELDS, 3), (SCHEMA_V4_RESPONSE_FIELDS, 4)):
            for k in fields:
                if self.schema < version or d.get(k) is None:
                    d.pop(k, None)
        return d

    @property
    def previous_hash(self) -> str:
        return self.previous_receipt_hash

    def compute_hash(self) -> str:
        """SHA-256 over the canonical JSON of the hashed fields."""
        return canonical_hash(self.to_canonical_dict())

    def to_storage_dict(self) -> Dict[str, Any]:
        """The line written to receipts.jsonl: hashed fields, the hash, and trace_id when set."""
        d = self.to_canonical_dict()
        d["receipt_hash"] = self.receipt_hash
        if self.trace_id:
            d["trace_id"] = self.trace_id
        return d

    def to_dict(self) -> Dict[str, Any]:
        """Full serializable dictionary including the calculated receipt_hash."""
        return self.to_storage_dict()

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> ExecutionReceipt:
        """Instantiates an ExecutionReceipt from a stored line (any schema version)."""
        def opt_int(k):
            return int(data[k]) if data.get(k) is not None else None
        extra = {k: data.get(k) for k in SCHEMA_V2_IDENTITY_FIELDS + SCHEMA_V3_TRACE_FIELDS + SCHEMA_V4_RESPONSE_FIELDS}
        extra["child_stdin_bytes"] = opt_int("child_stdin_bytes")
        extra["response_secrets_redacted_count"] = opt_int("response_secrets_redacted_count")
        return cls(
            schema=int(data.get("schema", 1)),
            sequence_id=int(data["sequence_id"]),
            timestamp_utc=str(data["timestamp_utc"]),
            request_id=str(data["request_id"]),
            session_id=str(data["session_id"]),
            principal_id=str(data["principal_id"]),
            tool_name=str(data["tool_name"]),
            arguments_hash=str(data["arguments_hash"]),
            policy_id=str(data["policy_id"]),
            policy_hash=str(data["policy_hash"]),
            cbac_decision=str(data["cbac_decision"]),
            difc_decision=str(data["difc_decision"]),
            aia_decision=str(data["aia_decision"]),
            arbiter_decision=str(data["arbiter_decision"]),
            backend_execution_count=opt_int("backend_execution_count"),
            execution_observation=str(data["execution_observation"]),
            reason_code=str(data["reason_code"]),
            previous_receipt_hash=str(data["previous_receipt_hash"]),
            receipt_hash=str(data["receipt_hash"]),
            workflow_id=data.get("workflow_id"),
            workflow_state_before=data.get("workflow_state_before"),
            workflow_transition=data.get("workflow_transition"),
            workflow_state_after=data.get("workflow_state_after"),
            workflow_rule=data.get("workflow_rule"),
            execution_certainty=data.get("execution_certainty", "KNOWN"),
            trace_id=data.get("trace_id"),
            **extra,
        )


@dataclass
class VerificationResult:
    valid: bool
    total_receipts: int = 0
    allow_count: int = 0
    block_count: int = 0
    escalate_count: int = 0
    observed_execution_count: int = 0
    unknown_execution_count: int = 0
    zero_execution_count: int = 0
    head_sequence_id: Optional[int] = None
    head_receipt_hash: Optional[str] = None
    error_message: Optional[str] = None
    error_sequence_id: Optional[int] = None


@dataclass
class LedgerStatus:
    ledger_path: str
    chain_length: int
    allow_count: int
    block_count: int
    escalate_count: int
    chain_integrity: str  # "VALID", "CORRUPTED", "EMPTY"
    security_invariant: str  # "VALID", "VIOLATED", "N/A"
    head_hash: Optional[str] = None
    head_sequence_id: Optional[int] = None
