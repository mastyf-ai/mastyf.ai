/**
 * Verifies the Shield gateway's execution-receipt ledger (~/.mastyf/receipts.jsonl): every receipt's
 * SHA-256 over its canonical form, the hash chain from the genesis hash, the sequence numbers, and the
 * zero-bytes invariant (a receipt that did not allow a call must record that nothing was sent).
 * Same rules as mastyf_gateway/receipts (models.py v4) and the dashboard's TypeScript ledger.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const GENESIS = '0'.repeat(64);
const V2 = ['server_id', 'server_name', 'client_name', 'command_digest', 'child_stdin_bytes'];
const V3 = ['workflow_decision', 'cbac_latency_ms', 'difc_latency_ms', 'workflow_latency_ms', 'aia_latency_ms', 'total_latency_ms', 'aia_engine', 'aia_model', 'aia_invariant_violation'];
const V4 = ['response_firewall_decision', 'response_firewall_action', 'response_firewall_reason', 'response_secrets_redacted_count'];
const WORKFLOW = ['workflow_id', 'workflow_state_before', 'workflow_transition', 'workflow_state_after', 'workflow_rule', 'execution_certainty'];
const FLOATS = new Set(['cbac_latency_ms', 'difc_latency_ms', 'workflow_latency_ms', 'aia_latency_ms', 'total_latency_ms']);

function canonical(value: unknown, key?: string): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return key && FLOATS.has(key) && Number.isInteger(value) ? `${value}.0` : JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonical(obj[k], k)}`).join(',')}}`;
}

export function shieldReceiptHash(r: Record<string, unknown>): string {
  const schema = Number(r.schema ?? 1);
  const core: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'receipt_hash' || k === 'trace_id') continue;
    if (WORKFLOW.includes(k) && r.workflow_id == null) continue;
    if (V2.includes(k) && (schema < 2 || v == null)) continue;
    if (V3.includes(k) && (schema < 3 || v == null)) continue;
    if (V4.includes(k) && (schema < 4 || v == null)) continue;
    core[k] = v;
  }
  return createHash('sha256').update(canonical(core), 'utf8').digest('hex');
}

export interface ShieldLedgerCheck {
  present: boolean;
  entries: number;
  valid: boolean;
  blocked: number;
  error?: string;
}

export function verifyShieldLedger(file: string): ShieldLedgerCheck {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { present: false, entries: 0, valid: false, blocked: 0 };
  }
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const out: ShieldLedgerCheck = { present: lines.length > 0, entries: lines.length, valid: true, blocked: 0 };
  let prev = GENESIS;
  for (let i = 0; i < lines.length; i++) {
    let r: Record<string, unknown>;
    try {
      r = JSON.parse(lines[i]!) as Record<string, unknown>;
    } catch {
      return { ...out, valid: false, error: `receipt ${i}: not JSON` };
    }
    if (r.sequence_id !== i) return { ...out, valid: false, error: `receipt ${i}: sequence gap (found ${String(r.sequence_id)})` };
    if (r.previous_receipt_hash !== prev) return { ...out, valid: false, error: `receipt ${i}: does not follow the receipt before it` };
    if (r.receipt_hash !== shieldReceiptHash(r)) return { ...out, valid: false, error: `receipt ${i}: content does not match its hash` };
    if (r.arbiter_decision !== 'ALLOW') {
      out.blocked++;
      if (r.execution_observation !== 'NOT_SENT' || (r.backend_execution_count ?? 0) !== 0) {
        return { ...out, valid: false, error: `receipt ${i}: a refused call records that it was sent` };
      }
    }
    prev = String(r.receipt_hash);
  }
  return out;
}
