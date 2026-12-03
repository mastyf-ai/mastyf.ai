'use client';

import { useMemo, useState } from 'react';

type V = 'allow' | 'review' | 'block';
type Rec = { seq: number; tool: string; verdict: V; hash: string; prev: string };

// Tiny deterministic stand-in hash for the demo (the product uses SHA-256 and Ed25519 signatures).
function h(s: string) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b + s.charCodeAt(i), 2246822519); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
const body = (r: Rec) => `${r.seq}|${r.tool}|${r.verdict}|${r.prev}`;

const BASE: { seq: number; tool: string; verdict: V }[] = [
  { seq: 1, tool: 'read_file', verdict: 'allow' },
  { seq: 2, tool: 'run_sql', verdict: 'review' },
  { seq: 3, tool: 'create_transfer', verdict: 'block' },
  { seq: 4, tool: 'send_email', verdict: 'allow' },
  { seq: 5, tool: 'addCollaborator', verdict: 'block' },
];

/** Signed, hash-chained receipts: edit or delete a past decision and see exactly where verification fails. */
export function ReceiptChain() {
  const original = useMemo(() => {
    let prev = '0'.repeat(16);
    return BASE.map((r) => { const rec = { ...r, prev, hash: '' }; rec.hash = h(body(rec)); prev = rec.hash; return rec; });
  }, []);
  const [edited, setEdited] = useState<number | null>(null);
  const [deleted, setDeleted] = useState<number | null>(null);

  const shown = original
    .map((r) => (r.seq === edited ? { ...r, verdict: (r.verdict === 'block' ? 'allow' : 'block') as V } : r))
    .filter((r) => r.seq !== deleted);
  const status = shown.map((r, i) => {
    if (h(body(r)) !== r.hash) return 'edited';
    const expectPrev = i === 0 ? '0'.repeat(16) : shown[i - 1].hash;
    if (r.prev !== expectPrev || r.seq !== i + 1) return 'gap';
    return 'ok';
  });
  const bad = status.findIndex((s) => s !== 'ok');
  const reset = () => { setEdited(null); setDeleted(null); };

  return (
    <div className="fs-chain">
      <div className="fs-chain__row">
        {shown.map((r, i) => (
          <div key={r.seq} className={`fs-block is-${status[i]}`}>
            <span className="fs-block__seq">#{r.seq}</span>
            <code className="fs-block__tool">{r.tool}</code>
            <span className={`fs-pill fs-pill--${r.verdict}`}>{r.verdict}</span>
            <span className="fs-block__h">hash {r.hash.slice(0, 8)}…</span>
            <span className="fs-block__h">prev {r.prev.slice(0, 8)}…</span>
            <span className="fs-block__acts">
              <button type="button" onClick={() => { reset(); setEdited(r.seq); }} disabled={edited !== null || deleted !== null}>Edit</button>
              <button type="button" onClick={() => { reset(); setDeleted(r.seq); }} disabled={edited !== null || deleted !== null || i === shown.length - 1}>Delete</button>
            </span>
            {i < shown.length - 1 && <span className={`fs-link ${status[i + 1] === 'gap' ? 'is-bad' : ''}`} aria-hidden="true" />}
          </div>
        ))}
      </div>
      <div className="fs-chain__foot">
        <p className={`fs-chain__status ${bad === -1 ? 'is-ok' : 'is-bad'}`} role="status">
          {bad === -1 && '✓ Chain verifies: every receipt matches its signature and links to the one before it.'}
          {bad !== -1 && status[bad] === 'edited' && `✗ Receipt #${shown[bad].seq} was changed after it was signed: its contents no longer match its hash. Everything else still verifies, so you know exactly which record was altered.`}
          {bad !== -1 && status[bad] === 'gap' && `✗ A receipt is missing before #${shown[bad].seq}: the sequence skips and the link to the previous receipt is broken.`}
        </p>
        {(edited !== null || deleted !== null) && <button type="button" className="btn" onClick={reset}>Restore</button>}
      </div>
      <p className="fs-footnote">Illustration. Real receipts use SHA-256 and Ed25519 signatures, hold a salted fingerprint of the input rather than the input itself, and can be verified offline with our verifier and public key. Signed checkpoints you keep catch a rewrite of the whole history.</p>
    </div>
  );
}
