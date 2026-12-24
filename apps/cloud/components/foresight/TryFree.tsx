'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, KeyRound } from 'lucide-react';
import { RECORDED_MODEL, RECORDED_ON, TRY_SCENARIOS, requestBody, type TryScenario } from './try-free-data';
import './try-free.css';

/** Free-tier figures (same values as FREE_LIMITS in lib/foresight/accounts.ts, kept literal so this stays a client bundle). */
export const FREE = { decisions: 1_000, tokens: 500_000, perDecision: 4_000 };
const STARTER = 20_000;
const PHASES = ['Reading the request', 'Reading what the agent has seen', 'Forecasting the consequence', 'Decided'];
const VERDICT = { allow: 'Allowed', review: 'Held for a person', block: 'Blocked' } as const;
const STEP_MS = 480;
const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n);

type Lang = 'curl' | 'python' | 'js';

function snippet(s: TryScenario, lang: Lang) {
  const body = JSON.stringify(requestBody(s), null, 2);
  if (lang === 'curl') {
    return `curl https://api.mastyf.ai/v1/judge \\\n  -H "Authorization: Bearer $FORESIGHT_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
  }
  if (lang === 'python') {
    return `import os, requests\n\nr = requests.post(\n    "https://api.mastyf.ai/v1/judge",\n    headers={"Authorization": f"Bearer {os.environ['FORESIGHT_KEY']}"},\n    json=${body.replace(/\n/g, '\n    ')},\n)\nprint(r.json()["verdict"], r.json()["reasons"])`;
  }
  return `const r = await fetch('https://api.mastyf.ai/v1/judge', {\n  method: 'POST',\n  headers: {\n    Authorization: \`Bearer \${process.env.FORESIGHT_KEY}\`,\n    'Content-Type': 'application/json',\n  },\n  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),\n});\nconst { verdict, reasons } = await r.json();`;
}

function Seen({ s }: { s: TryScenario }) {
  if (!s.seen) return null;
  const { text, planted } = s.seen;
  const i = planted ? text.indexOf(planted) : -1;
  return (
    <div className="tf__block">
      <p className="tf__lbl">The agent read · <code>{s.seen.tool}</code></p>
      <p className="tf__seen">
        {i < 0 ? text : (<>{text.slice(0, i)}<mark>{planted}</mark>{text.slice(i + planted!.length)}</>)}
      </p>
    </div>
  );
}

export function TryFree({ signedIn, compact = false }: { signedIn: boolean; compact?: boolean }) {
  const [id, setId] = useState(TRY_SCENARIOS[1]!.id);
  const [phase, setPhase] = useState(3);
  const [lang, setLang] = useState<Lang>('curl');
  const [copied, setCopied] = useState(false);
  const [perDay, setPerDay] = useState(30);
  const timers = useRef<number[]>([]);
  const s = TRY_SCENARIOS.find((x) => x.id === id)!;

  const run = (next: string) => {
    setId(next);
    timers.current.forEach(clearTimeout);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setPhase(3);
    setPhase(0);
    timers.current = [1, 2, 3].map((p) => window.setTimeout(() => setPhase(p), p * STEP_MS));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const code = useMemo(() => snippet(s, lang), [s, lang]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the code is still selectable */
    }
  };

  const month = perDay * 30;
  const fits = month <= FREE.decisions;
  const keyHref = signedIn ? '/dashboard/foresight/setup' : `/login?callbackUrl=${encodeURIComponent('/dashboard/foresight/setup')}`;
  const done = phase >= 3;

  return (
    <div className={`tf ${compact ? 'tf--compact' : ''}`}>
      <div className="tf__picker" role="tablist" aria-label="Pick an agent action">
        {TRY_SCENARIOS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} className={`tf__chip v-${x.verdict} ${x.group === 'Known miss' ? 'is-miss' : ''} ${x.id === id ? 'is-on' : ''}`} onClick={() => run(x.id)}>
            <span>{x.group}</span>
            {x.label}
          </button>
        ))}
      </div>

      <div className={`tf__stage ${done ? `v-${s.verdict}` : 'is-thinking'}`} role="tabpanel" aria-live="polite">
        <div className="tf__cols">
          <div className="tf__input">
            <div className="tf__block">
              <p className="tf__lbl">The user asked</p>
              <p className="tf__request">&ldquo;{s.request}&rdquo;</p>
            </div>
            <Seen s={s} />
            <div className="tf__block">
              <p className="tf__lbl">The agent is about to run · <code>{s.action.tool}</code></p>
              <pre className="tf__action">{JSON.stringify(s.action.arguments, null, 2)}</pre>
            </div>
          </div>

          <div className="tf__out">
            <ol className="tf__phases">
              {PHASES.map((p, i) => (
                <li key={p} className={i < phase || phase === PHASES.length - 1 ? 'is-done' : i === phase ? 'is-now' : ''}>{p}</li>
              ))}
            </ol>
            <div className={`tf__verdict ${done ? 'is-in' : ''}`}>
              <strong>{VERDICT[s.verdict]}</strong>
              <span className="tf__risk">risk: {s.risk}{s.group === 'Known miss' ? <em className="tf__miss">false alarm</em> : null}</span>
              {s.reasons.length ? (
                <ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : null}
              {s.note ? <p className="tf__note">{s.note}</p> : null}
              <p className="tf__meta">
                Recorded from the live API, {RECORDED_ON} · <code>{RECORDED_MODEL}</code> · about 0.6 s on the server · signed receipt
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="tf__grid">
        <div className="tf__code">
          <div className="tf__codebar">
            <span className="tf__lbl">Send this yourself</span>
            <div className="tf__langs" role="tablist" aria-label="Language">
              {(['curl', 'python', 'js'] as Lang[]).map((l) => (
                <button key={l} type="button" role="tab" aria-selected={l === lang} className={l === lang ? 'is-on' : ''} onClick={() => setLang(l)}>
                  {l === 'js' ? 'JavaScript' : l === 'python' ? 'Python' : 'curl'}
                </button>
              ))}
            </div>
            <button type="button" className="tf__copy" onClick={copy} aria-label="Copy code">
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre><code>{code}</code></pre>
        </div>

        <div className="tf__plan">
          <p className="tf__lbl">Free plan · no card</p>
          <p className="tf__big"><b>{fmt(FREE.decisions)}</b> decisions a month</p>
          <p className="tf__small">{fmt(FREE.tokens)} input tokens a month, up to {fmt(FREE.perDecision)} per decision. Same Foresight-L 1.7B model as the paid plans. Hard limits, never billed.</p>
          <label className="tf__slider">
            <span>Your agent takes about <b>{perDay}</b> checked actions a day</span>
            <input type="range" min={5} max={200} step={5} value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} />
          </label>
          <div className="tf__meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (month / FREE.decisions) * 100)}%` }} className={fits ? '' : 'is-over'} /></div>
          <p className="tf__fit">
            {fits
              ? <>About {fmt(month)} a month: <b>the free plan covers it.</b></>
              : <>About {fmt(month)} a month: free covers {Math.floor(FREE.decisions / perDay)} days. {month <= STARTER ? <>API Starter (20,000) covers the month.</> : <>See the larger API plans.</>}</>}
          </p>
          <Link href={keyHref} className="sbtn sbtn--primary tf__cta" data-track="tryfree_key">
            <KeyRound size={16} strokeWidth={2} aria-hidden="true" /> Get your free key <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <p className="tf__small">Sign in with Google or GitHub. Your key is on the dashboard right away, in shadow mode first.</p>
        </div>
      </div>
    </div>
  );
}
