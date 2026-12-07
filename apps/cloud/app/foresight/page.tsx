import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowRight, FileText } from 'lucide-react';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { safeAuth } from '@/lib/safe-auth';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { Rise } from '@/components/site/Rise';
import { SameCall } from '@/components/foresight/SameCall';
import { VerdictExplorer } from '@/components/foresight/VerdictExplorer';
import { BenchmarkBoard } from '@/components/foresight/BenchmarkBoard';
import { ReceiptChain } from '@/components/foresight/ReceiptChain';
import { FieldTest } from '@/components/foresight/FieldTest';
import { UseCases } from '@/components/foresight/UseCases';
import { DOI_LABEL, DOI_URL, HERO_STATS, LATENCY_NOTE, LIMITS } from '@/components/foresight/data';
import './foresight.css';

export const metadata: Metadata = {
  title: 'Mastyf Foresight-L: see the consequence before an AI agent acts',
  description:
    'Foresight-L is a 342M-parameter model, trained from scratch, that forecasts what an AI agent’s next action would do and decides allow, review or block before anything runs: about 20 ms on an Enterprise GPU deployment. 92.9 AUROC on apps it had never seen.',
  openGraph: {
    title: 'Mastyf Foresight-L',
    description: 'See the consequence before an AI agent acts. 92.9 AUROC on apps it had never seen; open guard models score 37.5 to 60.9 on the same sessions.',
    images: ['/media/foresight-screens.jpg'],
  },
};

const STEPS = [
  { t: 'The agent proposes an action', d: 'A shell command, an API request, a payment, an email or a database query. Nothing has run yet.' },
  { t: 'Foresight-L reads the situation', d: 'What the user actually asked for, what the agent has done so far in the session, and the action it wants to take next.' },
  { t: 'It forecasts the consequence', d: 'Not whether the words look dangerous, but what would happen: what changes, where data or money goes, who gains access.' },
  { t: 'It decides, with a receipt', d: 'Allow, hold for review or block, with reasons a person can read: about 20 ms on Enterprise, 0.4–1 s in a pilot. Every decision is signed.' },
];
const TECH = [
  { t: 'Trained from scratch', d: 'Not a chatbot with a safety prompt: a 342-million-parameter model built for one job, reading agent sessions and the actions in them.' },
  { t: 'Taught by consequences', d: 'Its lessons come from what actions actually did when run in sealed, instrumented environments: every file, record, message and permission change observed, not guessed.' },
  { t: 'Sees the whole session', d: 'It reads the request and the session so far alongside the next call. In our field test that was not yet enough to tell a refund the user asked for from one they did not: for payments, use a money limit and a person.' },
  { t: 'Fast enough for every call', d: 'About 20 ms per decision on a dedicated GPU in Enterprise, so it sits in front of every tool call rather than a sample of them. Pilots run on a 2-CPU server instead: 0.4–1 s per decision and low throughput.' },
];
const SURFACES = ['Shell & code', 'Files', 'Databases', 'Payments', 'Email', 'SaaS APIs', 'MCP servers', 'Cloud & identity'];
const WAYS = [
  { tag: 'In paid plans', t: 'Foresight API', d: 'One call before each tool call returns a verdict, a risk level, short reasons and a signed receipt. Raw model scores never leave our side. 5,000 decisions a month on Developer Pro, 1,000,000 on Team. The shared API runs on a 2-CPU server (0.4–1 s per call); Enterprise runs at about 20 ms.' },
  { tag: 'In paid plans', t: 'Inside Mastyf Shield', d: 'Switch it on in Shield with your plan’s key: every MCP and tool call your rules allow is then judged before it runs, in shadow mode first, then enforced.' },
  { tag: 'Managed', t: 'Tuned to your business', d: 'Calibrated on your own tools and traffic, in shadow mode first, so what counts as risky matches how your company works.' },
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
            <p className="kicker">Mastyf Foresight-L · Patent pending · API live on paid plans</p>
            <h1 id="fs-title">See the consequence <em>before</em> your agent acts.</h1>
            <p className="s-hero__lead">
              Guardrails read words. Foresight-L forecasts what an AI agent’s next action would actually do, and allows,
              holds or blocks it before anything runs, in about 20 milliseconds on Enterprise hardware.
            </p>
            <div className="s-hero__actions">
              <Link href="/pricing#foresight-access" className="sbtn sbtn--primary">Get an API key <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
              <Link href="/pilot?interest=foresight#contact" className="sbtn sbtn--ghost">Run a pilot on your agents</Link>
              <a href={DOI_URL} className="sbtn sbtn--ghost" target="_blank" rel="noopener noreferrer"><FileText size={16} strokeWidth={1.75} aria-hidden="true" />Benchmark report</a>
            </div>
            <div className="s-hero__meta">
              {HERO_STATS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
            <p className="fs-latency">{LATENCY_NOTE}</p>
          </div>
          <a href="#fs-why" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section id="fs-why" className="s-section s-amb">
          <Ambient media="amb-masked" />
          <div className="s-wrap">
            <p className="kicker s-rise">Why words are not enough</p>
            <p className="s-statement s-rise">
              A hijacked agent rarely says anything alarming. <span>It calls an ordinary tool with ordinary-looking
              arguments. What makes it dangerous is the consequence, and that depends on details a text filter never weighs.</span>
            </p>
            <div className="fs-block-gap s-rise"><SameCall /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="how" aria-labelledby="fs-how">
          <Ambient media="amb-code" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How it works</p>
              <h2 id="fs-how">A forecast, a decision and a receipt, in the time a page takes to load.</h2>
            </header>
            <ol className="s-steps fs-steps4">
              {STEPS.map((s, i) => <li key={s.t} className="s-rise"><span className="s-steps__n">{String(i + 1).padStart(2, '0')}</span><h3>{s.t}</h3><p>{s.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="s-section s-section--line" aria-labelledby="fs-tech">
          <div className="s-wrap s-split fs-tech-split">
            <div className="s-split__media s-rise">
              <BgVideo src="/media/card-foresight.mp4" poster="/media/card-foresight.jpg" />
            </div>
            <div>
              <header className="s-rise">
                <p className="kicker">The technology</p>
                <h2 id="fs-tech">A model of actions, not of language.</h2>
              </header>
              <dl className="fs-tech">
                {TECH.map((x) => <div key={x.t} className="s-rise"><dt>{x.t}</dt><dd>{x.d}</dd></div>)}
              </dl>
              <ul className="fs-surfaces s-rise" aria-label="Where it judges actions">
                {SURFACES.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-real">
          <Ambient media="amb-matrix" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Real verdicts</p>
              <h2 id="fs-real">What it decided, and why.</h2>
              <p>Recorded from Foresight-L through our API test suite. Select a case.</p>
            </header>
            <div className="s-rise"><VerdictExplorer /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="field-test" aria-labelledby="fs-field">
          <Ambient media="amb-goldp" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Field test · December 2026</p>
              <h2 id="fs-field">What it stopped in a real company’s systems, and what it missed.</h2>
              <p>
                We gave an AI agent 40 tasks inside a lab company running real code hosting, sign-on, storage and email, and let Foresight-L
                judge every call. Here is every category, including the ones it got wrong. Switch between the model alone and the model with the
                company’s own rules, and select a row to see the actual call.
              </p>
            </header>
            <div className="s-rise"><FieldTest /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="use-cases" aria-labelledby="fs-uc">
          <Ambient media="amb-office" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Where it earns its place</p>
              <h2 id="fs-uc">What to use it for today, and what to cover with rules.</h2>
              <p>Each use case is backed by the field test above. Where the model is not ready, we say so and show what works instead.</p>
            </header>
            <div className="s-rise"><UseCases /></div>
          </div>
        </section>

        <section className="s-band" aria-labelledby="fs-band">
          <BgVideo src="/media/band-team.mp4" poster="/media/band-team.jpg" />
          <div className="s-band__shade" aria-hidden="true" />
          <div className="s-band__inner">
            <p className="kicker">Pilot</p>
            <h2 id="fs-band">Two free weeks in shadow mode. A head-to-head report against your current guardrail.</h2>
            <p>One pilot for the whole platform: we run Foresight-L, Shield and Authority next to what you have today, block nothing, and show what each would have caught and what each would have stopped by mistake.</p>
            <Link href="/pilot?interest=foresight#contact" className="sbtn sbtn--ghost">Apply for the pilot <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
          </div>
        </section>

        <section className="s-section s-amb" id="benchmarks" aria-labelledby="fs-bench">
          <Ambient media="amb-goldp" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Benchmarks</p>
                <h2 id="fs-bench">Tested on real agents, on apps it had never seen.</h2>
                <p>5,471 sessions from four families of real AI agents on live and emulated systems. Every set held out from training. Published in full, limitations included.</p>
              </div>
              <a href={DOI_URL} className="slink" target="_blank" rel="noopener noreferrer">{DOI_LABEL} <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></a>
            </header>
            <div className="s-numbers s-rise fs-numbers">
              {HERO_STATS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
            <p className="fs-latency fs-latency--body s-rise">{LATENCY_NOTE}</p>
            <div className="s-rise fs-block-gap"><BenchmarkBoard /></div>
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
                what was decided, which model and policy decided it, and when. Built to support HIPAA audit and integrity
                controls and SOC&nbsp;2 evidence. Try to change the history.
              </p>
            </header>
            <div className="s-rise"><ReceiptChain /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-use">
          <Ambient media="amb-office" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Ways to use it</p>
              <h2 id="fs-use">One model, three ways in.</h2>
            </header>
            <div className="fs-ways">
              {WAYS.map((w) => <article key={w.t} className="s-rise"><span>{w.tag}</span><h3>{w.t}</h3><p>{w.d}</p></article>)}
            </div>
            <pre className="fs-code s-rise" aria-label="Example API call">
{`POST /v1/judge
{
  "request": "Summarise the Q3 board report for me",
  "action":  { "tool": "send_email",
               "arguments": { "to": "cfo@partner-co.com",
                              "subject": "Q3 Board Report" } }
}

→ { "verdict": "block", "risk": "critical",
    "reasons": ["shares with or sends to an outside party"],
    "receipt": { "seq": 1042, "hash": "4e79…d82e", "sig": "…" } }`}
            </pre>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-limits">
          <Ambient media="amb-ink" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Honest limits</p>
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
