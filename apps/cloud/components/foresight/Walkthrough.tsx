'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Copy } from 'lucide-react';
import { DecisionMap } from '@/components/foresight-console/DecisionMap';
import type { Receipt } from '@/lib/foresight/console/types';
import { READY, ROUTES, RUN, RUN_ON, type Route } from './walkthrough-data';
import './walkthrough.css';

// Shadow mode: every call ran, so `enforce` is always "allow".
const RUN_RECEIPTS = RUN.map(([session_id, tool, verdict], i) => ({ body: { kind: 'decision', seq: i + 1, session_id, tool, verdict, enforce: 'allow' } })) as unknown as Receipt[];

function Code({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      window.setTimeout(() => setDone(false), 1600);
    } catch {
      /* clipboard blocked: the code is still selectable */
    }
  };
  return (
    <div className="wt__code">
      <pre tabIndex={0}><code>{text}</code></pre>
      <button type="button" onClick={copy} aria-label="Copy code">
        {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function Step({ n, title, who, children }: { n: number; title: string; who: string; children: React.ReactNode }) {
  return (
    <li className="wt__step">
      <span className="wt__n" aria-hidden="true">{n}</span>
      <div className="wt__body">
        <h3>{title}</h3>
        <p className="wt__who">{who}</p>
        {children}
      </div>
    </li>
  );
}

/** From a new key to enforcement, for the reader's own setup: pick how the agents run and every step follows. */
export function Walkthrough({ signedIn }: { signedIn: boolean }) {
  const [id, setId] = useState<Route['id']>('curl');
  const r = ROUTES.find((x) => x.id === id)!;
  const picker = (labelledby: string) => (
    <div className="wt__routes" role="group" aria-labelledby={labelledby}>
      {ROUTES.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === id} className={x.id === id ? 'is-on' : ''} onClick={() => setId(x.id)}>
          {x.label}
        </button>
      ))}
    </div>
  );
  const to = (path: string) => (signedIn ? path : `/login?callbackUrl=${encodeURIComponent(path)}`);

  return (
    <div className="wt">
      <div className="wt__pick">
        <p id="wt-pick">How do your agents run?</p>
        {picker('wt-pick')}
        <p className="wt__covers" aria-live="polite"><b>What gets checked:</b> {r.covers}</p>
      </div>

      <ol className="wt__steps">
        <Step n={1} title="Get your key" who="Workspace admin">
          <p>
            Sign in with Google or GitHub, open <Link href={to('/dashboard/foresight/setup')}>Foresight-L → Setup &amp; key</Link> and
            choose <b>Create key</b> (or <b>Show key</b> if you already have one). The free plan includes 1,000 decisions a month, no card needed.
          </p>
          <p>The key starts with <code>fsk_</code>. Keep it in your secret manager, and never in browser code or a repository.</p>
        </Step>

        <Step n={2} title="Connect any agent" who={id === 'claude-code' || id === 'shield' || id === 'connect' ? 'On each machine' : 'Where your agents or gateway run'}>
          <p id="wt-pick2">Choose your agent to see its steps:</p>
          {picker('wt-pick2')}
          <p>{r.connect.text}{id === 'shield' ? <> <Link href="/shield">Get Shield</Link>.</> : null}</p>
          {r.connect.code?.map((c) => <Code key={c} text={c} />)}
        </Step>

        <Step n={3} title="See your first decision arrive" who="Whoever set it up">
          <p>{r.first.text}</p>
          {r.first.code ? <Code text={r.first.code} /> : null}
          <p>
            It appears on the <Link href={to('/dashboard/foresight')}>Foresight-L overview</Link> within a few seconds. If nothing shows up,
            the calls are not reaching Foresight-L: check the key and step 2 again.
          </p>
          <figure className="wt__map">
            <DecisionMap receipts={RUN_RECEIPTS} />
            <figcaption>
              The dashboard’s decision map, showing a test run of ours: {RUN.length} calls we wrote and sent to the live API in shadow mode on {RUN_ON}.
              None was carried out. One hold was a false alarm: a routine reply to a customer.
            </figcaption>
          </figure>
        </Step>

        <Step n={4} title="Let it watch, and mark what it gets wrong" who="Security or the agent’s owner">
          <p>
            In shadow mode every call still runs, and Foresight-L records what it would have stopped. In
            the <Link href={to('/dashboard/foresight/live')}>Live feed</Link>, open a decision and choose <b>Right call</b> or <b>False alarm</b>.
          </p>
          <p>The <Link href={to('/dashboard/foresight/shadow')}>Shadow report</Link> tells you when it is ready for your traffic. Aim for:</p>
          <ul>
            <li>{READY.judged} or more real calls judged</li>
            <li>{READY.labelled} or more decisions marked by your team</li>
            <li>agreement with your team at least {READY.agreement}% of the time</li>
          </ul>
        </Step>

        <Step n={5} title="Add the rules only you know" who="Workspace admin">
          <p>
            On the <Link href={to('/dashboard/foresight/rules')}>Rules</Link> tab, allow tools that keep raising false alarms, and hold or block what must
            never slip through. For example: hold payouts above your approval limit, hold email to outside addresses, or never delete a backup.
          </p>
        </Step>

        <Step n={6} title="Switch on enforcement" who="Workspace admin, on a paid plan">
          <p>In the <Link href={to('/dashboard/foresight/shadow')}>Shadow report</Link>, choose <b>Switch to enforce</b>. This applies to the whole workspace, and you can switch back at any time.</p>
          <p>{r.enforce.text}</p>
          {r.enforce.code ? <Code text={r.enforce.code} /> : null}
          <p><b>When a call is held:</b> {r.held}</p>
        </Step>

        <Step n={7} title="Keep it running" who="Operations and audit">
          <dl>
            <div><dt>If Foresight-L can’t be reached</dt><dd>{r.outage}</dd></div>
            <div><dt>Usage</dt><dd>Setup &amp; key shows this month’s decisions and warns you at 80%. Once they run out, Foresight-L stops judging calls until the 1st (UTC) or a bigger <a href="#api">plan</a>.</dd></div>
            <div><dt>Audit</dt><dd>Every decision has a signed receipt. The <Link href={to('/dashboard/foresight/receipts')}>Receipts</Link> tab checks them in your browser. Save a checkpoint somewhere Mastyf cannot write, such as your SIEM.</dd></div>
            <div><dt>Leaked key</dt><dd>Choose <b>Replace key</b> on Setup &amp; key. The old key stops working everywhere, so repeat step 2 with the new one straight away.{id === 'connect' ? <> First run <code>npx @mastyf_ai/connect disconnect</code>, which clears the old key.</> : null}</dd></div>
          </dl>
        </Step>
      </ol>
    </div>
  );
}
