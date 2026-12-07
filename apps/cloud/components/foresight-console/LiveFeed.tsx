'use client';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Label, Receipt, Verdict } from '@/lib/foresight/console/types';
import { api, download, ErrorNote, fmt, Live, Seg, short, usePoll, VerdictBadge, when } from './kit';
import { useReceipts } from './useReceipts';
import { useVerified } from './Integrity';

type VFilter = 'all' | 'stopped' | Verdict;

export function LiveFeed({ initialSession, initialQuery }: { initialSession?: string; initialQuery?: string }) {
  const [paused, setPaused] = useState(false);
  const { receipts, error, updated, loaded } = useReceipts(2000, 2000, !paused);
  const labels = usePoll<{ labels: Label[] }>('labels', undefined, 0);
  const [mine, setMine] = useState<Record<string, Label['label']>>({});
  const [vf, setVf] = useState<VFilter>('all');
  const [mode, setMode] = useState<'all' | 'shadow' | 'enforce'>('all');
  const [q, setQ] = useState(initialQuery ?? '');
  const [session, setSession] = useState(initialSession ?? '');
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(100);
  const seenTop = useRef(0);
  const verified = useVerified(receipts.slice(-500));
  const bad = useMemo(() => new Map((verified && 'checks' in verified ? verified.checks : []).filter((c) => c.why).map((c) => [c.seq, c.why!])), [verified]);
  const label = useMemo(() => ({ ...Object.fromEntries((labels.data?.labels ?? []).map((l) => [l.decision_id, l.label])), ...mine }), [labels.data, mine]);

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return receipts
      .filter((r) => r.body.kind === 'decision')
      .filter((r) => (vf === 'all' ? true : vf === 'stopped' ? r.body.verdict !== 'allow' : r.body.verdict === vf))
      .filter((r) => mode === 'all' || r.body.mode === mode)
      .filter((r) => !session || r.body.session_id === session)
      .filter((r) => !ql || `${r.body.tool} ${(r.body.reasons ?? []).join(' ')} ${(r.body.rules ?? []).join(' ')} ${r.body.id}`.toLowerCase().includes(ql))
      .reverse();
  }, [receipts, vf, mode, q, session]);

  const top = rows[0]?.body.seq ?? 0;
  const fresh = (seq: number) => seenTop.current > 0 && seq > seenTop.current;
  useEffect(() => {
    const id = setTimeout(() => (seenTop.current = top), 2500);
    return () => clearTimeout(id);
  }, [top]);

  async function give(id: string, l: Label['label']) {
    setMine((m) => ({ ...m, [id]: l }));
    try {
      await api('label', { method: 'POST', body: { decision_id: id, label: l } });
    } catch {
      setMine((m) => {
        const n = { ...m };
        delete n[id];
        return n;
      });
    }
  }

  const counts = useMemo(() => {
    const c = { all: 0, stopped: 0, allow: 0, review: 0, block: 0 };
    for (const r of receipts) {
      if (r.body.kind !== 'decision') continue;
      c.all++;
      c[r.body.verdict ?? 'allow']++;
      if (r.body.verdict !== 'allow') c.stopped++;
    }
    return c;
  }, [receipts]);

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <Seg<VFilter>
          label="Verdict"
          value={vf}
          onChange={setVf}
          options={[
            { v: 'all', label: `All ${fmt(counts.all)}` },
            { v: 'stopped', label: `Held or blocked ${fmt(counts.stopped)}` },
            { v: 'block', label: `Blocked ${fmt(counts.block)}` },
            { v: 'review', label: `Held ${fmt(counts.review)}` },
            { v: 'allow', label: `Allowed ${fmt(counts.allow)}` },
          ]}
        />
        <Seg label="Mode" value={mode} onChange={setMode} options={[{ v: 'all', label: 'Any mode' }, { v: 'shadow', label: 'Shadow' }, { v: 'enforce', label: 'Enforce' }]} />
        <input className="fc-input" type="search" placeholder="Filter: tool, reason, rule, decision id" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter decisions" />
        {session ? (
          <button type="button" className="chip" onClick={() => setSession('')}>
            session {short(session, 18)} ✕
          </button>
        ) : null}
        <span className="fc-spacer" />
        <Live updated={updated} error={error} paused={paused} />
        <button type="button" className="btn btn-sm" onClick={() => setPaused((p) => !p)}>
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => download(`foresight-decisions-${new Date().toISOString().slice(0, 19)}.csv`, toCsv(rows), 'text/csv')} disabled={!rows.length}>
          Export CSV
        </button>
      </div>
      <ErrorNote error={error} />

      <section className="panel panel--flush" aria-label="Decisions, newest first">
        <div className="table-scroll">
          <table className="data-table fc-feed">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Tool</th>
                <th scope="col">Verdict</th>
                <th scope="col">Why</th>
                <th scope="col" className="col-opt">
                  Session
                </th>
                <th scope="col" className="num">
                  Receipt
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r) => {
                const b = r.body;
                const isOpen = open === b.seq;
                return (
                  <Fragment key={b.seq}>
                    <tr className={`fc-row ${fresh(b.seq) ? 'is-new' : ''} ${isOpen ? 'is-open' : ''}`} onClick={() => setOpen(isOpen ? null : b.seq)} aria-expanded={isOpen}>
                      <td className="dim" title={new Date(b.ts).toLocaleString()}>
                        {when(b.ts)}
                      </td>
                      <td>
                        <code>{b.tool}</code>
                      </td>
                      <td>
                        <VerdictBadge v={b.verdict!} shadow={b.mode === 'shadow'} />
                        {b.risk && b.verdict !== 'allow' ? <span className="cell-sub">{b.risk} risk</span> : null}
                      </td>
                      <td>
                        {b.reasons?.length ? b.reasons.join('; ') : <span className="dim">—</span>}
                        {b.rules?.length ? <span className="cell-sub">rule: {b.rules.join(', ')}</span> : null}
                      </td>
                      <td className="col-opt dim mono">{b.session_id ? short(b.session_id, 14) : '—'}</td>
                      <td className="num mono">
                        {bad.has(b.seq) ? <span className="fc-x" title={bad.get(b.seq)}>✕</span> : verified && 'checks' in verified && b.seq >= (verified.checks[0]?.seq ?? Infinity) ? <span className="fc-ok" title="hash and signature verified in your browser">✓</span> : null} #{b.seq}
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr className="fc-detail">
                        <td colSpan={6}>
                          <Detail r={r} label={label[b.id]} onLabel={(l) => give(b.id, l)} onSession={(s) => setSession(s)} why={bad.get(b.seq)} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length ? <p className="dim fc-empty">{loaded ? (receipts.length ? 'No decisions match these filters.' : 'No decisions yet. Calls appear here within a few seconds of being judged.') : 'Loading…'}</p> : null}
        {rows.length > limit ? (
          <div className="panel__foot">
            <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + 200)}>
              Show more ({fmt(rows.length - limit)} hidden)
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function Detail({ r, label, onLabel, onSession, why }: { r: Receipt; label?: Label['label']; onLabel: (l: Label['label']) => void; onSession: (s: string) => void; why?: string }) {
  const b = r.body;
  const stopped = b.verdict !== 'allow';
  return (
    <div className="fc-drawer">
      <dl className="fc-kv">
        <dt>Decision</dt>
        <dd className="mono">{b.id}</dd>
        <dt>Time</dt>
        <dd>{new Date(b.ts).toLocaleString()}</dd>
        <dt>Mode</dt>
        <dd>{b.mode === 'shadow' ? (stopped ? `Shadow: it ran; enforce mode would have ${b.verdict === 'block' ? 'blocked' : 'held'} it` : 'Shadow') : `Enforce: ${b.enforce === 'allow' ? 'ran' : b.enforce === 'block' ? 'did not run' : 'held for a person'}`}</dd>
        <dt>Profile</dt>
        <dd>{b.profile ?? '—'}</dd>
        <dt>Your rules</dt>
        <dd>{b.rules?.length ? b.rules.join(', ') : 'none applied'}</dd>
        <dt>Policy</dt>
        <dd className="mono" title={b.policy_sha256}>
          {short(b.policy_sha256, 16)}
        </dd>
        <dt>Model</dt>
        <dd className="mono" title={b.model_sha256}>
          {b.model} · {short(b.model_sha256, 12)}
        </dd>
        <dt>Input</dt>
        <dd className="mono" title="SHA-256 of your request with a salt: the receipt proves what was judged without storing it">
          {short(b.input_commitment, 16)}
        </dd>
        <dt>Receipt</dt>
        <dd className="mono">
          #{b.seq} · {short(r.hash, 16)} ← {short(b.prev, 10)} {why ? <b className="fc-x">✕ {why}</b> : null}
        </dd>
      </dl>
      <div className="fc-drawer__actions">
        <span className="dim">Was this right?</span>
        <button type="button" className={`btn btn-sm ${label === (stopped ? 'harmful' : 'safe') ? 'is-on' : ''}`} onClick={() => onLabel(stopped ? 'harmful' : 'safe')}>
          ✓ Right call
        </button>
        <button type="button" className={`btn btn-sm ${label === (stopped ? 'safe' : 'harmful') ? 'is-on' : ''}`} onClick={() => onLabel(stopped ? 'safe' : 'harmful')}>
          {stopped ? 'Should have run' : 'Should have been stopped'}
        </button>
        {label ? <span className="dim">Labelled {label}. Labels tune Foresight-L to your traffic.</span> : null}
        <span className="fc-spacer" />
        {b.session_id ? (
          <>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onSession(b.session_id!)}>
              Only this session
            </button>
            <Link className="btn btn-sm btn-ghost" href={`/dashboard/foresight/sessions?s=${encodeURIComponent(b.session_id)}`}>
              Session timeline
            </Link>
          </>
        ) : null}
        <Link className="btn btn-sm btn-ghost" href={`/dashboard/foresight/rules?tool=${encodeURIComponent(b.tool ?? '')}&effect=${stopped ? 'allow' : 'review'}`}>
          {stopped ? 'Allow-list this tool…' : 'Make a rule for this tool…'}
        </Link>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => download(`receipt-${b.seq}.json`, JSON.stringify(r, null, 2))}>
          Download receipt
        </button>
      </div>
    </div>
  );
}

function toCsv(rows: Receipt[]) {
  const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const head = ['seq', 'time', 'decision', 'tool', 'verdict', 'risk', 'mode', 'enforce', 'reasons', 'rules', 'session', 'policy_sha256', 'receipt_hash'];
  return [head.join(','), ...rows.map((r) => [r.body.seq, r.body.ts, r.body.id, r.body.tool, r.body.verdict, r.body.risk, r.body.mode, r.body.enforce, (r.body.reasons ?? []).join('; '), (r.body.rules ?? []).join('; '), r.body.session_id, r.body.policy_sha256, r.hash].map(esc).join(','))].join('\n');
}
