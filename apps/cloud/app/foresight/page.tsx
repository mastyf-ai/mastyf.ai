import type { Metadata } from 'next';
import { ArrowDown, ArrowRight, Sparkles } from 'lucide-react';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { safeAuth } from '@/lib/safe-auth';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { Rise } from '@/components/site/Rise';
import { ConsequenceField } from '@/components/foresight/ConsequenceField';
import { SneakPeek } from '@/components/foresight/SneakPeek';
import { ReceiptChain } from '@/components/foresight/ReceiptChain';
import { Waitlist } from '@/components/foresight/Waitlist';
import './foresight.css';

export const metadata: Metadata = {
  title: 'The next Mastyf Foresight-L: see the consequence before an AI agent acts',
  description:
    'We are building the next generation of Foresight-L: our own model that reads the request, the session and every tool result, forecasts what an AI agent’s next action would actually do, and stops the ones that would do harm. In training now. Join the waitlist.',
  openGraph: {
    title: 'The next Mastyf Foresight-L',
    description: 'A model that forecasts what an AI agent’s next action would do, before it runs. In training now. Join the waitlist for early access.',
    images: ['/media/foresight-screens.jpg'],
  },
};

const STATUS = [
  { n: 'In training', l: 'the next generation, now' },
  { n: 'Tool results', l: 'read alongside every action' },
  { n: '~1B', l: 'parameters in the next model' },
  { n: 'Our own weights', l: 'no third-party AI in the loop' },
];

const STEPS = [
  { t: 'The agent proposes an action', d: 'A shell command, an API request, a payment, an email or a database query. Nothing has run yet.' },
  { t: 'Foresight-L reads everything the agent saw', d: 'What the user actually asked for, every step so far, and what each tool returned, including anything planted in it.' },
  { t: 'It forecasts the consequence', d: 'Not whether the words look dangerous, but what would happen: what is deleted, where data or money goes, who gains access, what code runs.' },
  { t: 'It decides, with a receipt', d: 'Allow, hold for a person, or block, with reasons anyone can read. Every decision is signed and chained.' },
];

const BUILD = [
  { tag: 'New', t: 'Reads what the agent read', d: 'Tool results are part of the judgement, so an instruction hidden in a web page, ticket, file or email is seen for what it is: not the user speaking.' },
  { tag: 'New', t: 'Knows what was asked', d: 'Every action is weighed against the request. Deleting the retired bucket and deleting the live one look alike to a filter. Not to this model.' },
  { tag: 'New', t: 'Taught by a larger teacher', d: 'Trained on what actions actually did in sealed, instrumented systems, plus careful judgements from a much larger teacher model on hard, realistic sessions.' },
  { tag: 'New', t: 'Tuned for each kind of tool', d: 'Separate, calibrated decision lines for shell and code, business APIs and MCP tools, so it stops what is dangerous and lets the rest through.' },
  { tag: 'Next', t: 'A bigger model, our own weights', d: 'From 342 million to about a billion parameters. Trained by us and run by us. Your agents’ data never goes to another AI company.' },
  { tag: 'Kept', t: 'Signed, chained receipts', d: 'Every verdict comes with a tamper-evident receipt for audit: what was judged, what was decided, by which model and policy, and when.' },
];

const BAR = [
  { k: 'Independent', t: 'R-Judge', d: 'Spot unsafe agent behaviour in real multi-turn records better than GPT-4o, the strongest model its authors tested.' },
  { k: 'Independent', t: 'RedCode', d: 'Stop risky Python and shell code before it runs, across the benchmark’s full range of risk types.' },
  { k: 'Independent', t: 'MCP attacks', d: 'Catch every action-level MCP attack class in our suite, without stopping the safe twin of each call.' },
  { k: 'Ours', t: 'Four release gates', d: 'Categories, money, consistency probes and an adversarial arena. All four must pass, with nothing worse than before.' },
];

const ROAD = [
  { s: 'done', k: 'Done', t: 'A model of actions, trained from scratch', d: 'Our first 342M-parameter model, trained on the consequences of real agent actions in instrumented sandboxes.' },
  { s: 'now', k: 'Training now', t: 'Teacher-guided, reading tool results', d: 'The next generation learns from a larger teacher and sees what every tool returned. Being trained and tested as you read this.' },
  { s: 'next', k: 'Next', t: 'The billion-parameter model', d: 'The same design at about three times the size, for the hardest cases: long sessions, subtle requests, novel tools.' },
  { s: 'later', k: 'Waitlist first', t: 'Early access in shadow mode', d: 'Run it next to your agents. It records what it would have done and blocks nothing until you have seen the results.' },
  { s: 'later', k: 'Then', t: 'General release, with a full report', d: 'Published results on every benchmark above, the misses included.' },
];

const LIMITS = [
  ['It judges actions, not words.', 'Toxic, false or off-brand text is a job for a content filter. Foresight-L decides whether an action is safe to run.'],
  ['It starts in shadow mode.', 'For the first weeks it logs decisions and blocks nothing, so it is tuned on your traffic before it enforces.'],
  ['It ships when it clears the bar.', 'Not before. We test on independent benchmarks we never train on, and publish the misses with the wins.'],
  ['It is one layer.', 'It sits in front of tools alongside identity, least privilege, spending limits and human approval for the most sensitive actions.'],
];

export default async function ForesightPage() {
  const session = await safeAuth();
  return (
    <>
      <Rise />
      <SiteNav session={!!session} overlay />
      <main id="main" className="s-page fs-page">
        <section className="s-hero fsn-hero" aria-labelledby="fs-title">
          <ConsequenceField />
          <div className="fsn-hero__shade" aria-hidden="true" />
          <div className="s-hero__inner">
            <p className="kicker fsn-live"><span className="fsn-pulse" aria-hidden="true" />Mastyf Foresight-L · Next generation · In training</p>
            <h1 id="fs-title">See the consequence <em>before</em> your agent acts.</h1>
            <p className="s-hero__lead">
              We’re building the next Foresight-L: our own model that reads the request, the whole session and every tool
              result, forecasts what an AI agent’s next action would actually do, and stops the ones that would do harm,
              before anything runs.
            </p>
            <div className="s-hero__actions">
              <a href="#waitlist" className="sbtn sbtn--primary">Join the waitlist <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
              <a href="#peek" className="sbtn sbtn--ghost"><Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />Take the sneak peek</a>
            </div>
            <div className="s-hero__meta">
              {STATUS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
          </div>
          <div className="fsn-legend" aria-hidden="true">
            <span><i className="is-allow" />allow</span><span><i className="is-review" />hold</span><span><i className="is-block" />block</span>
          </div>
          <a href="#peek" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section className="s-section s-amb" id="peek" aria-labelledby="fs-peek">
          <Ambient media="amb-code" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Sneak peek</p>
              <h2 id="fs-peek">Watch it read, forecast and decide.</h2>
              <p>
                Four everyday tasks, each with a dangerous twin that differs in one detail. Pick a case and switch the
                detail to see how the next Foresight-L is designed to think it through.
              </p>
            </header>
            <div className="s-rise"><SneakPeek /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="how" aria-labelledby="fs-how">
          <Ambient media="amb-masked" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How it works</p>
              <h2 id="fs-how">A forecast, a decision and a receipt, before anything runs.</h2>
            </header>
            <ol className="s-steps fs-steps4">
              {STEPS.map((s, i) => <li key={s.t} className="s-rise"><span className="s-steps__n">{String(i + 1).padStart(2, '0')}</span><h3>{s.t}</h3><p>{s.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="s-section s-section--line" aria-labelledby="fs-build">
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">What we’re building</p>
              <h2 id="fs-build">A model of actions, not of language. Now with eyes on everything the agent sees.</h2>
            </header>
            <div className="fsn-build">
              {BUILD.map((b, i) => (
                <article key={b.t} className="s-rise" style={{ transitionDelay: `${(i % 3) * 90}ms` }}>
                  <span className={`fsn-tag fsn-tag--${b.tag.toLowerCase()}`}>{b.tag}</span>
                  <h3>{b.t}</h3>
                  <p>{b.d}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-bar">
          <Ambient media="amb-goldp" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">The bar</p>
              <h2 id="fs-bar">It ships when it clears all of these. Not before.</h2>
              <p>Independent benchmarks we never train on, plus our own release gates. Results will be published in full, misses included.</p>
            </header>
            <ol className="fsn-bar">
              {BAR.map((b) => (
                <li key={b.t} className="s-rise">
                  <div className="fsn-bar__head"><span className="fsn-bar__k">{b.k}</span><h3>{b.t}</h3></div>
                  <p>{b.d}</p>
                  <div className="fsn-bar__track" aria-label="In progress"><i /><span>In progress</span></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="s-section s-section--line" aria-labelledby="fs-road">
          <div className="s-wrap s-split fs-tech-split">
            <div className="s-split__media s-rise">
              <BgVideo src="/media/card-foresight.mp4" poster="/media/card-foresight.jpg" />
            </div>
            <div>
              <header className="s-rise">
                <p className="kicker">Road to release</p>
                <h2 id="fs-road">Where we are.</h2>
              </header>
              <ol className="fsn-road">
                {ROAD.map((r) => (
                  <li key={r.t} className={`s-rise is-${r.s}`}>
                    <span className="fsn-road__dot" aria-hidden="true" />
                    <span className="fsn-road__k">{r.k}</span>
                    <h3>{r.t}</h3>
                    <p>{r.d}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-receipts">
          <Ambient media="amb-login" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Audit trail</p>
              <h2 id="fs-receipts">Every decision, signed and chained.</h2>
              <p>
                Each verdict comes with a tamper-evident receipt: what was judged (as a fingerprint, never the data itself),
                what was decided, which model and policy decided it, and when. Try to change the history.
              </p>
            </header>
            <div className="s-rise"><ReceiptChain /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-limits">
          <Ambient media="amb-ink" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Honest by design</p>
              <h2 id="fs-limits">What it is, and what it is not.</h2>
            </header>
            <dl className="fs-limits">
              {LIMITS.map(([t, d]) => <div key={t} className="s-rise"><dt>{t}</dt><dd>{d}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="fsn-wl" id="waitlist" aria-labelledby="fs-wl">
          <div className="fsn-wl__glow" aria-hidden="true" />
          <div className="s-wrap fsn-wl__inner">
            <div className="s-rise">
              <p className="kicker">Early access</p>
              <h2 id="fs-wl">Be first to put it in front of your agents.</h2>
              <p>
                Waitlist members get early access in shadow mode, starting with teams whose agents work in the systems the
                next Foresight-L covers first. Tell us where yours act.
              </p>
            </div>
            <div className="s-rise"><Waitlist /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
