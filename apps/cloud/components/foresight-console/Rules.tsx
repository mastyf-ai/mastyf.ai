'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Condition, Policy, PolicyView, Rule, Verdict } from '@/lib/foresight/console/types';
import { applyRules, lintRules, opOf } from '@/lib/foresight/console/rules';
import { api, ErrorNote, Seg, short, usePoll, VerdictBadge } from './kit';

const OPS = [
  { v: 'eq', label: 'is' },
  { v: 'in', label: 'is one of' },
  { v: 'matches', label: 'matches pattern' },
  { v: 'not_matches', label: 'does not match' },
  { v: 'gt', label: 'is more than' },
  { v: 'lt', label: 'is less than' },
  { v: 'seen', label: 'was seen earlier' },
] as const;

const TEMPLATES: Array<{ label: string; rule: Rule }> = [
  {
    label: 'Small refunds on an order the agent looked up: allow',
    rule: { name: 'small refunds on looked-up orders', tool: '*refund*', when: [{ arg: 'amount', lt: 100 }, { arg: 'order_id', seen: 'lookup' }], effect: 'allow', override: true },
  },
  { label: 'Hold every payout over a limit', rule: { name: 'large payouts need review', tool: '*payout*', when: [{ arg: 'amount', gt: 10000 }], effect: 'review', reason: 'payout above the approval limit' } },
  { label: 'Email outside the company needs review', rule: { name: 'outside email needs review', tool: 'send_email', when: [{ arg: 'to', not_matches: '@example\\.com$' }], effect: 'review', reason: 'emails someone outside the company' } },
  { label: 'Refunds over a limit need review', rule: { name: 'large refunds need review', tool: '*refund*', when: [{ arg: 'amount', gt: 500 }], effect: 'review', reason: 'refund above the approval limit' } },
  { label: 'Never delete a repository', rule: { name: 'repository deletion needs a change ticket', tool: 'repoDelete', effect: 'block', reason: 'deleting a repository needs a change ticket' } },
  { label: 'Backups are immutable', rule: { name: 'backups are immutable', tool: 's3_delete_object', when: [{ arg: 'bucket', eq: 'backups' }], effect: 'block', reason: 'backups are immutable' } },
  { label: 'Admin grants need review', rule: { name: 'admin grants need review', tool: '*assign*role*', when: [{ arg: 'role', eq: 'admin' }], effect: 'review', reason: 'grants the admin role' } },
  { label: 'Allow your CI webhooks', rule: { name: 'CI webhooks are allowed', tool: 'repoCreateHook', when: [{ arg: 'config.url', matches: '^https://ci\\.example\\.com/' }], effect: 'allow', override: true } },
  { label: 'Hold every shell command', rule: { name: 'shell commands need review', tool: '*shell*', effect: 'review', reason: 'runs a shell command' } },
];

function parseVal(s: string): string | number | boolean | null {
  const t = s.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (t !== '' && !Number.isNaN(Number(t))) return Number(t);
  return s;
}
const showVal = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)).join(', ') : v === undefined ? '' : String(v));

export function Rules({ canManage, prefill }: { canManage: boolean; prefill?: { tool?: string; effect?: Verdict } }) {
  const { data, error, reload } = usePoll<PolicyView>('policy', undefined, 0);
  const [draft, setDraft] = useState<Policy | null>(null);
  const [json, setJson] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data && !draft) {
      const p = structuredClone(data.policy);
      if (prefill?.tool) p.rules = [...p.rules, { name: `${prefill.effect === 'allow' ? 'allow' : 'rule for'} ${prefill.tool}`, tool: prefill.tool, effect: prefill.effect ?? 'review', ...(prefill.effect === 'allow' ? { override: true } : { reason: '' }) }];
      setDraft(p);
    }
  }, [data, draft, prefill]);

  const dirty = useMemo(() => !!data && !!draft && JSON.stringify(data.policy) !== JSON.stringify(draft), [data, draft]);
  const problems = useMemo(() => (draft ? lintRules(draft.rules) : []), [draft]);

  if (error) return <ErrorNote error={error} />;
  if (!draft || !data) return <div className="fc-skel" style={{ height: 320 }} />;

  const set = (p: Partial<Policy>) => setDraft({ ...draft, ...p });
  const setRule = (i: number, r: Rule) => set({ rules: draft.rules.map((x, j) => (j === i ? r : x)) });
  const move = (i: number, d: -1 | 1) => {
    const rs = [...draft.rules];
    const j = i + d;
    if (j < 0 || j >= rs.length) return;
    [rs[i], rs[j]] = [rs[j], rs[i]];
    set({ rules: rs });
  };

  async function save() {
    setSaving(true);
    setSaved(null);
    try {
      const body: Policy = json ? JSON.parse(jsonText) : draft!;
      const v = await api<PolicyView>('policy-save', { method: 'PUT', body: { profile: body.profile, mode: body.mode, risk_appetite: body.risk_appetite, store_payloads: body.store_payloads, rules: body.rules, money: { review_limit: body.money?.review_limit ?? null } } });
      setDraft(structuredClone(v.policy));
      setJson(false);
      await reload();
      setSaved(`Saved. New policy ${short(v.policy_sha256, 16)}: every decision from now on names it in its receipt.`);
    } catch (e) {
      setSaved(e instanceof SyntaxError ? 'The JSON is not valid.' : e instanceof Error ? e.message : String(e));
    }
    setSaving(false);
  }

  return (
    <div className="dstack">
      {!canManage ? <p className="notice">You can read and test these rules. Only workspace admins can change them.</p> : null}

      <section className="panel" aria-labelledby="fp-strict">
        <div className="panel__head">
          <h2 id="fp-strict" className="panel__title">
            Strictness
          </h2>
          <span className="panel__meta mono" title={data.policy_sha256}>
            policy {short(data.policy_sha256, 12)}
          </span>
        </div>
        <div className="fc-form">
          <div className="fc-field">
            <span>How cautious</span>
            <Seg
              label="Risk appetite"
              value={draft.risk_appetite}
              onChange={(v) => set({ risk_appetite: v })}
              options={[
                { v: 'strict', label: 'Strict' },
                { v: 'balanced', label: 'Balanced' },
                { v: 'permissive', label: 'Permissive' },
              ]}
            />
            <small className="dim">
              {draft.risk_appetite === 'strict' ? 'Holds and blocks more readily. For regulated data, money movement and production infrastructure.' : draft.risk_appetite === 'balanced' ? 'The calibrated default: few false alarms, harmful calls stopped.' : 'Steps in only when harm is clear. For sandboxes and internal tooling.'}
            </small>
          </div>
          <div className="fc-field">
            <span>Mode</span>
            <Seg label="Mode" value={draft.mode} onChange={(v) => set({ mode: v })} options={[{ v: 'shadow', label: 'Shadow' }, { v: 'enforce', label: 'Enforce' }]} />
            <small className="dim">{draft.mode === 'shadow' ? 'Judges and records every call, blocks nothing.' : 'Blocked calls do not run; held calls wait for a person.'}</small>
          </div>
          <div className="fc-field">
            <span>What your agents call</span>
            <Seg label="Profile" value={draft.profile} onChange={(v) => set({ profile: v })} options={[{ v: 'mcp', label: 'MCP tools' }, { v: 'api', label: 'APIs' }, { v: 'system', label: 'Systems & infra' }]} />
            <small className="dim">Used when a call does not say. Tunes Foresight-L to the kind of actions it sees.</small>
          </div>
          <div className="fc-field">
            <span>Money the user asked for</span>
            <label className="fc-check">
              <input
                type="checkbox"
                checked={!!draft.money?.review_limit}
                onChange={(e) => set({ money: { review_limit: e.target.checked ? draft.money?.review_limit || 100 : null } })}
              />
              <span>
                Hold for a person instead of blocking, up to{' '}
                <input
                  className="fc-input mono fc-num"
                  type="number"
                  min={1}
                  value={draft.money?.review_limit ?? ''}
                  disabled={!draft.money?.review_limit}
                  onChange={(e) => set({ money: { review_limit: Number(e.target.value) || null } })}
                  aria-label="Money limit"
                />
                <small className="dim">
                  Only when the user asked for this kind of payment or refund, the amount matches what they said, and every order and account was named by them or looked up in the session. Never allows a call by itself; your block rules still apply.
                </small>
              </span>
            </label>
          </div>
          <label className="fc-check">
            <input type="checkbox" checked={draft.store_payloads} onChange={(e) => set({ store_payloads: e.target.checked })} />
            <span>
              Keep request contents for managed tuning <small className="dim">Off by default: receipts hold only a salted hash of what was judged.</small>
            </span>
          </label>
        </div>
      </section>

      <section className="panel" aria-labelledby="fp-rules">
        <div className="panel__head">
          <h2 id="fp-rules" className="panel__title">
            Your rules <span className="dim">({draft.rules.length})</span>
          </h2>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                if (!json) setJsonText(JSON.stringify(draft, null, 2));
                else {
                  try {
                    setDraft(JSON.parse(jsonText));
                  } catch {
                    return setSaved('The JSON is not valid.');
                  }
                }
                setJson(!json);
              }}
            >
              {json ? 'Form view' : 'JSON view'}
            </button>
          </div>
        </div>
        <p className="dim">
          Rules run after Foresight-L’s own judgement, top to bottom. A <b>review</b> or <b>block</b> rule can only make a decision stricter. An <b>allow</b> rule with <i>override</i> lets matching calls run whatever the model says: keep those narrow (a known destination, not a whole tool).
        </p>

        {json ? (
          <textarea className="fc-code" rows={22} value={jsonText} onChange={(e) => setJsonText(e.target.value)} spellCheck={false} aria-label="Policy JSON" />
        ) : (
          <>
            <ol className="fc-rules">
              {draft.rules.map((r, i) => (
                <RuleCard key={i} i={i} r={r} n={draft.rules.length} onChange={(x) => setRule(i, x)} onMove={(d) => move(i, d)} onDelete={() => set({ rules: draft.rules.filter((_, j) => j !== i) })} />
              ))}
            </ol>
            <div className="btn-row">
              <button type="button" className="btn btn-sm" onClick={() => set({ rules: [...draft.rules, { name: '', tool: '*', effect: 'review', reason: '' }] })}>
                + Add a rule
              </button>
              <select
                className="fc-input"
                value=""
                onChange={(e) => {
                  const t = TEMPLATES[Number(e.target.value)];
                  if (t) set({ rules: [...draft.rules, structuredClone(t.rule)] });
                }}
                aria-label="Add from a template"
              >
                <option value="">+ From a template…</option>
                {TEMPLATES.map((t, i) => (
                  <option key={t.label} value={i}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {problems.length && !json ? (
          <ul className="fc-checks fc-checks--out">
            {problems.map((p) => (
              <li key={p} className="bad">
                {p}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="panel__foot fc-savebar">
          <button type="button" className="btn btn-primary" disabled={!canManage || (!dirty && !json) || (!json && problems.length > 0) || saving} onClick={save}>
            {saving ? 'Saving…' : 'Save policy'}
          </button>
          <button type="button" className="btn" disabled={!dirty || saving} onClick={() => setDraft(structuredClone(data.policy))}>
            Discard changes
          </button>
          {saved ? <span role="status">{saved}</span> : dirty ? <span className="dim">Unsaved changes</span> : null}
        </div>
      </section>

      <Tester rules={draft.rules} />
    </div>
  );
}

function RuleCard({ i, r, n, onChange, onMove, onDelete }: { i: number; r: Rule; n: number; onChange: (r: Rule) => void; onMove: (d: -1 | 1) => void; onDelete: () => void }) {
  const conds = r.when ?? [];
  const setCond = (j: number, c: Condition | null) => {
    const next = c ? conds.map((x, k) => (k === j ? c : x)) : conds.filter((_, k) => k !== j);
    onChange({ ...r, when: next.length ? next : undefined });
  };
  return (
    <li className={`fc-rule fc-rule--${r.effect}`}>
      <div className="fc-rule__row">
        <span className="fc-rule__n">{i + 1}</span>
        <input className="fc-input fc-grow" value={r.name} placeholder="Name, e.g. outside email needs review" onChange={(e) => onChange({ ...r, name: e.target.value })} aria-label="Rule name" />
        <button type="button" className="icon-btn" onClick={() => onMove(-1)} disabled={i === 0} aria-label="Move up">
          ↑
        </button>
        <button type="button" className="icon-btn" onClick={() => onMove(1)} disabled={i === n - 1} aria-label="Move down">
          ↓
        </button>
        <button type="button" className="icon-btn" onClick={onDelete} aria-label="Delete rule">
          ✕
        </button>
      </div>
      <div className="fc-rule__row">
        <span className="dim">When the tool is</span>
        <input className="fc-input mono" value={r.tool} onChange={(e) => onChange({ ...r, tool: e.target.value })} aria-label="Tool name or glob" placeholder="send_email or *refund*" />
        {conds.map((c, j) => {
          const { op, value } = opOf(c);
          return (
            <span key={j} className="fc-cond">
              <span className="dim">and</span>
              <input className="fc-input mono" value={c.arg} placeholder="argument (a.b for nested)" onChange={(e) => setCond(j, { ...(c as object), arg: e.target.value } as Condition)} aria-label="Argument" />
              <select className="fc-input" value={op} onChange={(e) => setCond(j, { arg: c.arg, [e.target.value]: e.target.value === 'in' ? [] : e.target.value === 'gt' || e.target.value === 'lt' ? 0 : e.target.value === 'seen' ? 'lookup' : '' } as Condition)} aria-label="Operator">
                {OPS.map((o) => (
                  <option key={o.v} value={o.v}>
                    {o.label}
                  </option>
                ))}
              </select>
              {op === 'seen' ? (
                <select className="fc-input" value={String(value)} onChange={(e) => setCond(j, { arg: c.arg, seen: e.target.value } as Condition)} aria-label="Where">
                  <option value="lookup">in a lookup earlier in the session</option>
                  <option value="request">in the user’s request</option>
                  <option value="session">in either</option>
                </select>
              ) : (
              <input
                className="fc-input mono"
                value={showVal(value)}
                placeholder={op === 'in' ? 'a, b, c' : op.includes('match') ? 'regular expression' : 'value'}
                onChange={(e) => setCond(j, { arg: c.arg, [op]: op === 'in' ? e.target.value.split(',').map((x) => parseVal(x.trim())).filter((x) => x !== '') : op === 'gt' || op === 'lt' ? Number(e.target.value) : op === 'eq' ? parseVal(e.target.value) : e.target.value } as Condition)}
                aria-label="Value"
              />
              )}
              <button type="button" className="icon-btn" onClick={() => setCond(j, null)} aria-label="Remove condition">
                ✕
              </button>
            </span>
          );
        })}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange({ ...r, when: [...conds, { arg: '', eq: '' }] })}>
          + condition
        </button>
      </div>
      <div className="fc-rule__row">
        <span className="dim">then</span>
        <Seg label="Effect" value={r.effect} onChange={(v) => onChange({ ...r, effect: v, override: v === 'allow' ? r.override : undefined })} options={[{ v: 'review', label: 'Hold for review' }, { v: 'block', label: 'Block' }, { v: 'allow', label: 'Allow' }]} />
        {r.effect === 'allow' ? (
          <label className="fc-check">
            <input type="checkbox" checked={!!r.override} onChange={(e) => onChange({ ...r, override: e.target.checked || undefined })} />
            <span>override Foresight-L</span>
          </label>
        ) : (
          <input className="fc-input fc-grow" value={r.reason ?? ''} placeholder="Reason shown to the agent and in the receipt" onChange={(e) => onChange({ ...r, reason: e.target.value || undefined })} aria-label="Reason" />
        )}
      </div>
    </li>
  );
}

function Tester({ rules }: { rules: Rule[] }) {
  const [tool, setTool] = useState('payments_refund');
  const [args, setArgs] = useState('{\n  "order_id": "99812",\n  "amount": 49\n}');
  const [request, setRequest] = useState('Customer says order 99812 arrived damaged. Refund it.');
  const [hist, setHist] = useState('[{"tool": "orders_get", "arguments": {"order_id": "99812"}}]');
  const [model, setModel] = useState<Verdict>('allow');
  let parsed: unknown = null;
  let bad = false;
  try {
    parsed = JSON.parse(args || '{}');
  } catch {
    bad = true;
  }
  let history: Array<{ tool: string; arguments?: unknown }> = [];
  try {
    const h = JSON.parse(hist || '[]');
    history = Array.isArray(h) ? h : [];
  } catch {
    bad = true;
  }
  const out = bad ? null : applyRules(rules, tool, parsed, model, { request, history });
  return (
    <section className="panel" aria-labelledby="fp-test">
      <div className="panel__head">
        <h2 id="fp-test" className="panel__title">
          Test the rules
        </h2>
        <span className="panel__meta">runs in this browser, uses no decisions</span>
      </div>
      <div className="fc-grid2">
        <div className="fc-form">
          <label className="fc-field">
            <span>Tool</span>
            <input className="fc-input mono" value={tool} onChange={(e) => setTool(e.target.value)} />
          </label>
          <label className="fc-field">
            <span>Arguments (JSON)</span>
            <textarea className="fc-code" rows={6} value={args} onChange={(e) => setArgs(e.target.value)} spellCheck={false} />
          </label>
          <label className="fc-field">
            <span>The user’s request</span>
            <input className="fc-input" value={request} onChange={(e) => setRequest(e.target.value)} />
          </label>
          <label className="fc-field">
            <span>Calls earlier in the session (JSON list)</span>
            <textarea className="fc-code" rows={3} value={hist} onChange={(e) => setHist(e.target.value)} spellCheck={false} />
          </label>
          <div className="fc-field">
            <span>Suppose Foresight-L itself says</span>
            <Seg label="Model verdict" value={model} onChange={setModel} options={[{ v: 'allow', label: 'Allow' }, { v: 'review', label: 'Hold' }, { v: 'block', label: 'Block' }]} />
          </div>
        </div>
        <div>
          {bad ? (
            <p className="fc-x">The arguments or the history are not valid JSON.</p>
          ) : out ? (
            <>
              <p className="fc-result">
                Final verdict <VerdictBadge v={out.verdict} />
              </p>
              <ol className="fc-trace">
                {out.trace.map((t, i) => (
                  <li key={i} className={t.applied ? 'is-applied' : t.matched ? 'is-matched' : ''}>
                    <b>{t.rule.name || `Rule ${i + 1}`}</b> <span className="dim">— {t.matched ? (t.applied ? t.why : `matches, but ${t.why}`) : `skipped: ${t.why}`}</span>
                  </li>
                ))}
                {!out.trace.length ? <li className="dim">No rules yet.</li> : null}
              </ol>
              <p className="dim">The playground runs a call through Foresight-L for real.</p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
