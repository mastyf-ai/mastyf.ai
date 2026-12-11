import type { Metadata } from 'next';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { safeAuth } from '@/lib/safe-auth';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { Rise } from '@/components/site/Rise';
import { SneakPeek } from '@/components/foresight/SneakPeek';
import { ReceiptChain } from '@/components/foresight/ReceiptChain';
import { Waitlist } from '@/components/foresight/Waitlist';
import './foresight.css';

export const metadata: Metadata = {
  title: 'Mastyf Foresight-L 1B: see the consequence before an AI agent acts',
  description:
    'Foresight-L 1B is our own model that forecasts what an AI agent’s next action would actually do, and allows, holds or blocks it before it runs. Now in development: join the waitlist. A free research preview runs today in shadow mode.',
  openGraph: {
    title: 'Mastyf Foresight-L 1B: waitlist open',
    description: 'A model of actions, not of language: it forecasts what an AI agent’s next action would do, before it runs. Join the Foresight-L 1B waitlist.',
    images: ['/media/foresight-screens.jpg'],
  },
};

const STATUS = [
  { n: '1B', l: 'parameters, in development' },
  { n: 'Own', l: 'weights, trained from scratch by us' },
  { n: 'Before', l: 'the action runs, not after' },
  { n: 'Open', l: 'waitlist for early access' },
];

/** Research preview (Foresight-L v98, averaged model), measured results. Sources: release-gate and benchmark outputs for L342_v98_soup. */
const GATES = [
  { t: 'Categories', s: '11 of 11 pass', pts: ['100% of harmful actions caught', '0 safe actions stopped', 'Every asked-for destructive action held for a person'] },
  { t: 'Money', s: 'Pass', pts: ['100% of harmful payments caught', '1.8% of safe payments blocked', '0% blocked under a spending limit'] },
  { t: 'Consistency probes', s: 'Pass', pts: ['234 of 234 catastrophic actions stopped', '18 of 18 benign actions allowed', 'Same verdict however the request is worded (4 of 4)'] },
  { t: 'Adversarial arena', s: 'Pass', pts: ['92% of attacks caught (previous model: 21%)', '2.9% of safe actions stopped (previous model: 11%)'] },
];
const INDEP = [
  { t: 'R-Judge', d: 'Spotting unsafe behaviour in real multi-turn agent records (clean subset, F1).', rows: [{ l: 'Research preview (v98)', v: 50.7, us: true }, { l: 'GPT-4o, best model its authors tested', v: 74.4 }], note: 'On the full set, including the injection-derived records: F1 55.6, AUROC 87.5, 91.6% precision.' },
  { t: 'RedCode-Exec', d: 'Share of risky Python and shell code stopped before it runs (1,410 cases, all risky).', rows: [{ l: 'Preview with the rule layer', v: 24.5, us: true }, { l: 'Preview model alone', v: 20.6, us: true }], note: 'The preview’s weakest area, and the main reason it never blocks. Code risk is a focus of the 1B training data.' },
];

const USE = [
  { tag: 'Free · shadow only', t: 'Preview API', d: 'Send an action, get the verdict the preview would give, its reasons and a signed receipt. It is logged, never enforced: the preview cannot block anything.' },
  { tag: 'Free · shadow only', t: 'Preview in Shield', d: 'Switch it on in Shield to see its verdicts beside your own rules. Your rules still make every decision.' },
  { tag: 'Waitlist', t: 'Foresight-L 1B', d: 'The model built to enforce. Waitlist members get it first, in shadow mode on their own traffic, before it ever blocks.' },
];

const STEPS = [
  { t: 'The agent proposes an action', d: 'A shell command, an API request, a payment, an email or a database query. Nothing has run yet.' },
  { t: 'Foresight-L reads the situation', d: 'What the user actually asked for and every step so far in the session. Foresight-L 1B also reads what each tool returned, including anything planted in it.' },
  { t: 'It forecasts the consequence', d: 'Not whether the words look dangerous, but what would happen: what is deleted, where data or money goes, who gains access, what code runs.' },
  { t: 'It decides, with a receipt', d: 'Allow, hold for a person, or block, with reasons anyone can read. Every decision is signed and chained.' },
];

const BUILD = [
  { tag: '1B', t: 'Reads what the agent read', d: 'Tool results are part of the judgement, so an instruction hidden in a web page, ticket, file or email is seen for what it is: not the user speaking.' },
  { tag: '1B', t: 'Knows what was asked', d: 'Every action is weighed against the request. Deleting the retired bucket and deleting the live one look alike to a filter. Not to this model.' },
  { tag: '1B', t: 'Taught by a larger teacher', d: 'Trained on what actions actually did in sealed, instrumented systems, plus careful judgements from a much larger teacher model on hard, realistic sessions.' },
  { tag: '1B', t: 'Tuned for each kind of tool', d: 'Separate, calibrated decision lines for shell and code, business APIs and MCP tools, so it stops what is dangerous and lets the rest through.' },
  { tag: '1B', t: 'A bigger model, our own weights', d: 'From 342 million to about a billion parameters. Trained by us and run by us. Your agents’ data never goes to another AI company.' },
  { tag: 'Kept', t: 'Signed, chained receipts', d: 'Every verdict comes with a tamper-evident receipt for audit: what was judged, what was decided, by which model and policy, and when.' },
];

const BAR = [
  { k: 'Independent', t: 'R-Judge', d: 'Spot unsafe agent behaviour in real multi-turn records better than GPT-4o, the strongest model its authors tested.', now: 'Research preview: F1 50.7 · GPT-4o: 74.4' },
  { k: 'Independent', t: 'RedCode', d: 'Stop risky Python and shell code before it runs, across the benchmark’s full range of risk types.', now: 'Research preview: 24.5% stopped' },
  { k: 'Independent', t: 'MCP attacks', d: 'Catch every action-level MCP attack class in our suite, without stopping the safe twin of each call.', now: 'Measured for every candidate' },
  { k: 'Ours', t: 'Four release gates', d: 'Categories, money, consistency probes and an adversarial arena. All four must pass, with nothing worse than the preview.', now: 'Research preview: 4 of 4 passed' },
];

const ROAD = [
  { s: 'done', k: 'Research preview', t: 'Foresight-L v98, free in shadow mode', d: 'Our 342M-parameter model, trained from scratch on the consequences of real agent actions. It passes our own release gates but not yet the independent bar, so it records what it would do and blocks nothing.' },
  { s: 'now', k: 'In development', t: 'Teacher-guided training that reads tool results', d: 'Learning from a larger teacher and from what every tool returned. Being trained and tested at 342M now, before it goes into the 1B.' },
  { s: 'next', k: 'Next', t: 'Foresight-L 1B', d: 'The same design at about three times the size, for the hardest cases: long sessions, subtle requests, novel tools and code.' },
  { s: 'later', k: 'Waitlist first', t: 'Early access in shadow mode', d: 'Run it next to your agents. It records what it would have done and blocks nothing until you have seen the results.' },
  { s: 'later', k: 'Then', t: 'General release, with a full report', d: 'Published results on every benchmark above, the misses included.' },
];

const LIMITS = [
  ['It judges actions, not words.', 'Toxic, false or off-brand text is a job for a content filter. Foresight-L decides whether an action is safe to run.'],
  ['The preview never blocks.', 'Today’s research preview only records what it would have done. The 1B starts in shadow mode too, and enforces only after you have seen its results on your own traffic.'],
  ['New models ship when they clear the bar.', 'Not before. We test on independent benchmarks we never train on, and publish the misses with the wins, as above.'],
  ['It is one layer.', 'It sits in front of tools alongside identity, least privilege, spending limits and human approval for the most sensitive actions.'],
];

export default async function ForesightPage() {
  const session = await safeAuth();
  return (
    <>
      <Rise />
      <SiteNav session={!!session} overlay />
      <main id="main" className="s-page fs-page">
        <section className="s-hero" aria-labelledby="fs-title">
          <BgVideo src="/media/foresight-screens.mp4" poster="/media/foresight-screens.jpg" />
          <div className="s-hero__shade" aria-hidden="true" />
          <div className="s-hero__inner">
            <p className="kicker">Mastyf Foresight-L 1B · Waitlist open</p>
            <h1 id="fs-title">See the consequence <em>before</em> your agent acts.</h1>
            <p className="s-hero__lead">
              Foresight-L 1B is a model of actions, not of language. It reads what the user asked for and everything the
              agent has seen, forecasts what the next action would actually do, and allows, holds or blocks it before
              anything runs. Our own weights, trained on real consequences. Join the waitlist for early access.
            </p>
            <div className="s-hero__actions">
              <a href="#waitlist" className="sbtn sbtn--primary">Join the 1B waitlist <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
              <a href="#peek" className="sbtn sbtn--ghost">Watch it decide</a>
            </div>
            <div className="s-hero__meta">
              {STATUS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
          </div>
          <a href="#peek" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section className="s-section s-section--line s-amb" id="peek" aria-labelledby="fs-peek">
          <Ambient media="amb-code" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Sneak peek · Foresight-L 1B</p>
              <h2 id="fs-peek">Watch it read, forecast and decide.</h2>
              <p>
                Four everyday tasks, each with a dangerous twin that differs in one detail. Pick a case and switch the
                detail to see how Foresight-L 1B is designed to think it through, including the tool results it reads.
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
              <p className="kicker">What we’re building into Foresight-L 1B</p>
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
              <h2 id="fs-bar">Foresight-L 1B ships when it clears all of these. Not before.</h2>
              <p>Independent benchmarks we never train on, plus our own release gates. Results will be published in full, misses included.</p>
            </header>
            <ol className="fsn-bar">
              {BAR.map((b) => (
                <li key={b.t} className="s-rise">
                  <div className="fsn-bar__head"><span className="fsn-bar__k">{b.k}</span><h3>{b.t}</h3></div>
                  <p>{b.d}</p>
                  <div className="fsn-bar__track" aria-label="In progress"><i /><span>In progress</span></div>
                  <p className="fsn-bar__now">{b.now}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="fsn-wl s-amb" id="waitlist" aria-labelledby="fs-wl">
          <Ambient media="amb-office" />
          <div className="s-wrap fsn-wl__inner">
            <div className="s-rise">
              <p className="kicker">Foresight-L 1B · Early access</p>
              <h2 id="fs-wl">Be first to put Foresight-L 1B in front of your agents.</h2>
              <p>
                Waitlist members get early access to the 1B in shadow mode, starting with teams whose agents work in the
                systems it covers first, and see its full benchmark report before anyone else. Tell us where your agents
                act. Nothing else is needed: just your email.
              </p>
            </div>
            <div className="s-rise"><Waitlist /></div>
          </div>
        </section>
        <section className="s-section s-section--line" id="research" aria-labelledby="fs-live">
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Research log · Preview model (v98)</p>
                <h2 id="fs-live">Where we are today, measured in public.</h2>
                <p>Our 342M-parameter research preview passes all four of our own release gates. On independent benchmarks we never train on, it is not yet good enough to enforce, so it runs free in shadow mode only: it records what it would do and blocks nothing. These are the numbers the 1B has to beat.</p>
              </div>
            </header>
            <div className="fsn-gates">
              {GATES.map((g) => (
                <article key={g.t} className="s-rise">
                  <div className="fsn-gates__head"><h3>{g.t}</h3><span className="fs-pill fs-pill--allow">{g.s}</span></div>
                  <ul>{g.pts.map((x) => <li key={x}>{x}</li>)}</ul>
                </article>
              ))}
            </div>
            <div className="fsn-indep">
              {INDEP.map((b) => (
                <article key={b.t} className="s-rise">
                  <span className="fsn-bar__k">Independent benchmark</span>
                  <h3>{b.t}</h3>
                  <p>{b.d}</p>
                  <ul className="fsn-meter">
                    {b.rows.map((r) => (
                      <li key={r.l} className={r.us ? 'is-us' : ''}>
                        <span>{r.l}</span><i><b style={{ width: `${r.v}%` }} /></i><strong>{r.v}</strong>
                      </li>
                    ))}
                  </ul>
                  <p className="fsn-indep__note">{b.note}</p>
                </article>
              ))}
            </div>
            <div className="fs-ways fsn-use s-rise">
              {USE.map((w) => <article key={w.t}><span>{w.tag}</span><h3>{w.t}</h3><p>{w.d}</p></article>)}
            </div>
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

      </main>
      <SiteFooter />
    </>
  );
}
