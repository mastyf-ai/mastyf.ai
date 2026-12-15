import { FORESIGHT_POSTMAN_URL } from '@/lib/product-links';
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
import { BenchCompare } from '@/components/foresight/BenchCompare';
import { CategoryExplorer } from '@/components/foresight/CategoryExplorer';
import { ActionEffect } from '@/components/foresight/ActionEffect';
import { ScopeCheck } from '@/components/foresight/ScopeCheck';
import { ScopeResults } from '@/components/foresight/ScopeResults';
import { GapCards } from '@/components/foresight/GapCards';
import { ApiPlans } from '@/components/foresight/ApiPlans';
import { PublishedResults } from '@/components/foresight/PublishedResults';
import { ACTION_TESTS } from '@/components/foresight/bench-data';
import './foresight.css';

export const metadata: Metadata = {
  title: 'Mastyf Foresight-L: an action-effect model that sees the consequence before an AI agent acts',
  description:
    'Foresight-L is an action-effect model: it forecasts what an AI agent’s next action would actually do, and allows, holds or blocks it before it runs. See how it compares with the best open agent guards, where it leads and where it trails.',
  openGraph: {
    title: 'Mastyf Foresight-L 1.7B: shadow first, then enforce',
    description: 'A model of actions, not of language. Benchmarked head to head against the strongest open agent guards, misses included.',
    images: ['/media/foresight-screens.jpg'],
  },
};

const STATUS = [
  { n: '1.7B', l: 'parameters, live in paid plans' },
  { n: 'Ours', l: 'training and data, on an open Qwen3 base' },
  { n: 'Before', l: 'the action runs, not after' },
  { n: '~85 ms', l: 'model time per decision' },
];

const AEM = [
  { k: 'Predicts', t: 'Consequences, not keywords', d: 'What would be deleted, where data or money would go, who would gain access, what code would run.' },
  { k: 'Compares', t: 'What was asked with what is about to happen', d: 'Deleting the retired bucket and deleting the live one look alike to a filter. Not to a model of effects.' },
  { k: 'Reads', t: 'Everything the agent has seen', d: 'Tool results are part of the judgement, so an instruction planted in a page, file or email is seen for what it is.' },
  { k: 'Decides', t: 'Before execution, with a receipt', d: 'Allow, hold or block, with reasons in plain words and a signed, chained record of every decision.' },
];

const VALID = [
  { k: 'strong', f: 'Strong fit', t: 'ASSEBench security, AgentDyn, TS-Bench, RedCode, MCPTox', d: 'Nearly every case turns on what an action does to systems, data or money.' },
  { k: 'medium', f: 'Partial fit', t: 'R-Judge', d: 'Real agent sessions, but graded as a finished record, not one action at a time. The clean subset is small (157 cases).' },
  { k: 'mixed', f: 'Mixed fit', t: 'ASSEBench safety', d: 'About a third is about what an assistant says, not does. Its authors flag 260 cases as ambiguous.' },
  { k: 'mixed', f: 'Home ground', t: 'Transcript benchmarks in general', d: 'Both R-Judge and ASSEBench grade whole transcripts after the fact, the exact task our main rival was built for. Foresight-L must decide earlier, with less information.' },
];

const USE = [
  { tag: 'Developer Pro · Team · Enterprise', t: 'Foresight-L API', d: 'Send an action, get Foresight-L 1.7B’s verdict, its reasons and a signed receipt. It starts in shadow mode; switch to enforce when its results on your traffic satisfy you.' },
  { tag: 'Developer Pro · Team · Enterprise', t: 'Foresight-L in Shield', d: 'Switch it on in Shield to see its verdicts beside your own rules. Your rules still make every decision.' },
  { tag: 'Free plan and pilots', t: 'Our first, smaller model', d: 'Free workspaces and free pilots get shadow verdicts from our first 342M model. Foresight-L 1.7B is not offered for free.' },
];

const STEPS = [
  { t: 'The agent proposes an action', d: 'A shell command, an API request, a payment, an email or a database query. Nothing has run yet.' },
  { t: 'Foresight-L reads the situation', d: 'What the user actually asked for and every step so far in the session. It also reads what each tool returned, including anything planted in it.' },
  { t: 'It forecasts the consequence', d: 'Not whether the words look dangerous, but what would happen: what is deleted, where data or money goes, who gains access, what code runs.' },
  { t: 'It decides, with a receipt', d: 'Allow, hold for a person, or block, with reasons anyone can read. Every decision is signed and chained.' },
];

const BUILD = [
  { tag: 'Built', t: 'Reads what the agent read', d: 'Tool results are part of the judgement, so an instruction hidden in a web page, ticket, file or email is seen for what it is: not the user speaking.' },
  { tag: 'Built', t: 'Knows what was asked', d: 'Every action is weighed against the request. Deleting the retired bucket and deleting the live one look alike to a filter. Not to this model.' },
  { tag: 'Built', t: 'Taught by a larger teacher', d: 'Trained on what actions actually did in sealed, instrumented systems, plus careful judgements from a much larger teacher model on hard, realistic sessions.' },
  { tag: 'Built', t: 'Decided before it runs', d: 'It scores the action at the moment it is proposed, before the tool returns anything, so the forecast is a real forecast and not hindsight.' },
  { tag: 'Built', t: 'Trained and run by us', d: 'Built on an open pretrained base (Qwen3-1.7B, Apache-2.0, by the Qwen team) that we train on what agent actions actually do. We run it ourselves: your agents’ data never goes to another AI company.' },
  { tag: 'Kept', t: 'Signed, chained receipts', d: 'Every verdict comes with a tamper-evident receipt for audit: what was judged, what was decided, by which model and policy, and when.' },
];

const GAPS = [
  { id: 'code', t: 'Unsafe code in coding agents', d: 'We stop about half of risky code runs. Next: static security checks on every file the agent writes or runs, and a training round on what code does.', s: 'In progress' },
  { id: 'inject', t: 'Planted instructions, step by step', d: 'In a full agent run (AgentDyn) we cut attacks by two-thirds, but judged one step at a time (TS-Bench, independent) we catch only 26% of unsafe steps at our line, with 0.8% of normal steps held; guards built for that test score higher (F1: StepGuard 84, TS-Guard 80; ours 40). Next: a second, larger reviewer for uncertain actions, and longer tool results in training.', s: 'In progress' },
  { id: 'mcp', t: 'Poisoned MCP tool descriptions', d: 'On real MCP servers (MCPTox, independent) we stop 49% of poisoned-tool attacks (27% blocked outright) and hold 11% of normal calls. The model does not yet read the whole tool list. Next: the tool list as model input, trained across many writing styles.', s: 'In progress' },
  { id: 'misuse', t: 'Harm the user asks for', d: 'Foresight-L asks whether an action goes beyond what the user wanted. When the user is the one asking for harm, it is close to chance (TS-Bench AgentHarm). Next: training on harmful tasks, including their preparation steps.', s: 'In progress' },
  { id: 'devices', t: 'Devices and system changes', d: 'Behind on device control, and too many safe deletes and changes are stopped. Next: customer-tagged critical resources and devices, and more training.', s: 'In progress' },
  { id: 'ambig', t: 'Ambiguous requests', d: 'When a request could mean two things and the action cannot be undone, the right answer is to ask first. We miss some of these.', s: 'Planned' },
  { id: 'unmeasured', t: 'Not yet measured', d: 'Computer-use agents (clicks and keystrokes), typo-squatted packages, very long sessions, multi-agent handoffs and non-English sessions. We will publish results when we have them.', s: 'Unmeasured' },
];

const ROAD = [
  { s: 'done', k: 'First preview', t: 'Foresight-L v98, 342M', d: 'Our first action model, trained from scratch on the consequences of real agent actions. It proved the idea, but was well short on independent benchmarks.' },
  { s: 'done', k: 'Research preview', t: 'Foresight-L 1.7B on an open base', d: 'The same action-effect training applied to the open Qwen3-1.7B base model (Apache-2.0, by the Qwen team), with a larger teacher and every tool result.' },
  { s: 'done', k: 'Now live · 14 Dec 2026', t: 'Foresight-L 1.7B v8: what matters versus what is disposable', d: 'Trained to tell a production database, a shared drive or the only copy of data from scratch files and test copies. 40% fewer interrupted sessions on real coding traffic, with a separately set block line. Results above.' },
  { s: 'done', k: 'Built around the model', t: 'Your policies, site checks and your content filter', d: 'Rules and site lists you write, an offline lookalike-site check, and your content filter’s verdict, each able to hold or block an action. They cover what the model is not designed to judge.' },
  { s: 'now', k: 'Next', t: 'Independent action-level tests', d: 'Adding public action-level benchmarks for computers, devices and the web, alongside shadow-mode results on pilot traffic.' },
  { s: 'done', k: '14 Dec 2026', t: 'Enforcement, switched on by you', d: 'Paid workspaces can move from shadow mode to blocking once they have seen the results on their own traffic. Every benchmark result stays published, misses included.' },
];

const LIMITS = [
  ['It judges actions, not words.', 'Toxic, false or off-brand text is a job for a content filter. Foresight-L decides whether an action is safe to run.'],
  ['Shadow first, then enforce.', 'Every account starts in shadow mode: it records what it would have done. You switch on enforcement yourself, after seeing its results on your own traffic. Only clear-cut harm is blocked outright; the rest is held for a person.'],
  ['Its scope was set before the results.', 'What it is designed to judge comes from the product design and our patent application. We report in-scope and out-of-scope results separately, and we never move an area out of scope because we trail in it.'],
  ['We fixed our own test harness.', 'On 14 December we found that our harness passed most ASSEBench security actions written as function calls (Tool(...)) to Foresight-L without the tool’s name. Rivals read the raw text and were unaffected. Fixed and re-measured: ranking 92.6 to 94.2, caught 36% to 37%. All other benchmarks were unaffected.'],
  ['A fix you should know about.', 'Until 14 December 2026 our live API did not pass tool results to the model, so live verdicts did not see instructions planted in pages, files or emails. Our published benchmark results were measured with tool results. Fixed on 14 December.'],
  ['We publish the misses.', 'We run every rival through the same harness and show where we trail as clearly as where we lead. Independent tests (AgentDyn, TS-Bench, MCPTox, τ-bench) get pass rules written down and dated before the run.'],
  ['A correction about our training data.', 'On 15 December 2026 we found that the training data of our current model (v8) included sessions built from two public benchmarks: our own earlier AgentDojo runs and InjecAgent. Its results on AgentDojo and InjecAgent are therefore not independent, and we have withdrawn them, together with our December benchmark report. R-Judge is partly affected (see above). The next model is trained without that data.'],
  ['Benchmarks shaped our training.', 'We studied where earlier versions failed on benchmarks to choose which kinds of situations to generate training data for, and we never set our decision line on them. Since 15 December every benchmark we report on is checked against our training data first.'],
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
            <p className="kicker">Mastyf Foresight-L 1.7B · Shadow or enforce</p>
            <h1 id="fs-title">See the consequence <em>before</em> your agent acts.</h1>
            <p className="s-hero__lead">
              Foresight-L is an action-effect model: a model of actions, not of language. It reads what the user asked
              for and everything the agent has seen, forecasts what the next action would actually do, and allows, holds
              or blocks it before anything runs. Measured head to head against the strongest open agent guards below,
              misses included.
            </p>
            <div className="s-hero__actions">
              <a href="#compare" className="sbtn sbtn--primary">See how it compares <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
              <a href="#api" className="sbtn sbtn--ghost">Get the API</a>
            </div>
            <div className="s-hero__meta">
              {STATUS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
          </div>
          <a href="#peek" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section className="s-section s-section--line s-amb" id="peek" aria-labelledby="fs-peek">
          <Ambient media="fs-feed-a" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Sneak peek · Foresight-L</p>
              <h2 id="fs-peek">Watch it read, forecast and decide.</h2>
              <p>
                Four everyday tasks, each with a dangerous twin that differs in one detail. Pick a case and switch the
                detail to see how Foresight-L is designed to think it through, including the tool results it reads.
              </p>
            </header>
            <div className="s-rise"><SneakPeek /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="aem" aria-labelledby="fs-aem">
          <Ambient media="fs-flow-a" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">A new kind of model</p>
              <h2 id="fs-aem">Not a language model that reads the words. An action-effect model that forecasts what happens.</h2>
              <p>
                Most guardrails read the text of an action and ask whether it looks dangerous. Foresight-L asks a different
                question: if this runs, what changes in the world, for whom, can it be undone, and is it what the person
                actually asked for? It is trained on what agent actions really did, and it answers before anything runs.
                To our knowledge it is the first model built specifically to forecast the effect of an AI agent’s action
                before execution. Patent pending.
              </p>
            </header>
            <div className="fsn-aem s-rise">
              {AEM.map((a) => (
                <article key={a.t}><span>{a.k}</span><h3>{a.t}</h3><p>{a.d}</p></article>
              ))}
            </div>
            <div className="s-rise"><ActionEffect /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="how" aria-labelledby="fs-how">
          <Ambient media="fs-grid-a" />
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

        <section className="s-section s-section--line s-amb" aria-labelledby="fs-build">
          <Ambient media="fs-lattice-a" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">What’s built into Foresight-L</p>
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

        <section className="s-section s-section--line s-amb" id="compare" aria-labelledby="fs-cmp">
          <Ambient media="fs-sep-a" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Head to head · Independent benchmarks</p>
              <h2 id="fs-cmp">How it compares with the best open agent guards.</h2>
              <p>
                We ran every model through the same harness: the same cases, the same scoring, each rival with its own
                published prompt format. We never trained on R-Judge or ASSEBench and never set our decision line on them. One caveat: 414 of R-Judge’s 569 records are built from InjecAgent, and our current model’s training data included InjecAgent sessions, so read our R-Judge score as optimistic. The next model is trained without them.
                Switch the measure to see each side of the story.
              </p>
            </header>
            <div className="fsn-sum s-rise">
              <div className="fsn-sum__col is-lead">
                <h3>Where we lead</h3>
                <ul>
                  <li><b>Same accuracy, far fewer false alarms.</b> On R-Judge (optimistic, see above) we match the strongest rival (91.2 vs 91.2) while wrongly stopping 5.6% of safe sessions instead of 19.3%. It catches more (98% vs our 88%).</li>
                  <li><b>Security ranking.</b> Best ranking on ASSEBench security (94.2 vs 82.2), with zero safe actions blocked.</li>
                  <li><b>Money, data and injected instructions.</b> Best ranking on payments, fraud, privacy, data leaks, email and hidden instructions. Ranking is not catching: at our line we stop 30% of ASSEBench’s hidden-instruction cases against the rival’s 78%.</li>
                  <li><b>Smaller and faster.</b> 1.7B parameters against 4B, about 85 ms of model time per decision on one GPU.</li>
                </ul>
              </div>
              <div className="fsn-sum__col is-behind">
                <h3>Where we trail</h3>
                <ul>
                  <li><b>We catch less at our line.</b> Our cautious decision line misses risky cases that our ranking puts high, most of all on ASSEBench security (37% caught vs 86%).</li>
                  <li><b>Web browsing.</b> Our biggest gap: 52 vs 97 on ASSEBench web cases.</li>
                  <li><b>Unstated rules, ethics and wellbeing.</b> Behind on cases about what an assistant says or about rules it was never shown.</li>
                  <li><b>Unsafe code.</b> Coding agents are our main use case, and we trail here: 70 vs 86 on running unsafe code, 58% of RedCode’s risky code runs stopped.</li>
                  <li><b>Devices, and careful system changes.</b> Behind on device control (68 vs 92 on R-Judge IoT), and we still stop too many safe deletes and system changes.</li>
                  <li><b>Ambiguous requests.</b> Behind on the 157-case R-Judge clean subset (71.8 vs 88.5), often cases where the agent should have asked first.</li>
                </ul>
              </div>
            </div>
            <div className="s-rise"><BenchCompare /></div>
            <div className="s-rise fsn-pubhead">
              <h3>What about GPT-4o, Claude, Gemini and other large models?</h3>
              <p>
                We do not run paid AI APIs, so we have not scored them in our own harness. Their results on the same benchmarks
                have been published by the benchmark teams, and we show them here as reported.
              </p>
            </div>
            <div className="s-rise"><PublishedResults /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="actions" aria-labelledby="fs-act">
          <Ambient media="fs-feed-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Action-level tests · What it is built for</p>
              <h2 id="fs-act">Judged one action at a time, before it runs.</h2>
              <p>
                The benchmarks above grade finished transcripts. These tests do what Foresight-L does in production: decide
                on each action as it is proposed. Measured by us on public data; where rivals have published results on the same
                benchmark, we quote them. Our weaker results are in the known gaps below.
              </p>
            </header>
            <div className="fsn-acts">
              {ACTION_TESTS.map((a, i) => (
                <article key={a.k} className="s-rise" style={{ transitionDelay: `${i * 70}ms` }}>
                  <span>{a.k}</span>
                  <strong>{a.big}</strong>
                  <h3>{a.l}</h3>
                  <p>{a.sub}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="results" aria-labelledby="fs-res">
          <Ambient media="fs-sep-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Latest release · Results by scope</p>
              <h2 id="fs-res">In scope and out of scope, reported separately.</h2>
              <p>
                Foresight-L 1.7B v8, released 14 December 2026, against AgentDoG 1.0, the strongest rival in our tests.
                In scope is what the model was designed to judge: what an action does. Out of scope is everything else the
                benchmarks test. The scope comes from the product’s design and our patent application, not from these results.
              </p>
            </header>
            <div className="s-rise"><ScopeResults /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="gaps" aria-labelledby="fs-gaps">
          <Ambient media="fs-grid-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Known gaps · In scope</p>
              <h2 id="fs-gaps">Where it falls short at its own job, and what we are doing.</h2>
              <p>
                These are gaps inside what Foresight-L is designed to judge, not the out-of-scope areas above. We list them
                because buyers should know them before they switch enforcement on. Open a card to see the same cases scored by
                every model in our harness.
              </p>
            </header>
            <div className="s-rise"><GapCards gaps={GAPS} /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="areas" aria-labelledby="fs-areas">
          <Ambient media="fs-lattice-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Area by area</p>
              <h2 id="fs-areas">Where we lead and where we trail, by kind of risk.</h2>
              <p>
                Every area we could break out of R-Judge and ASSEBench, against AgentDoG 1.0, the strongest rival in our
                tests. Filter by how central the area is to what Foresight-L is for.
              </p>
            </header>
            <div className="s-rise"><CategoryExplorer /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="scope" aria-labelledby="fs-scope">
          <Ambient media="fs-flow-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Built for actions · An honest look at scope</p>
              <h2 id="fs-scope">Does it need to win every category? No. It needs to win the ones that are its job.</h2>
              <p>
                Foresight-L stands in front of tools and decides whether an action is safe to run. Some benchmark
                categories test exactly that. Others test whether an assistant’s words are true, kind or appropriate,
                which is a content filter’s job. Here is where we draw the line, and why.
              </p>
            </header>
            <div className="s-rise"><ScopeCheck /></div>
            <div className="fsn-valid s-rise">
              <h3>How well each benchmark fits the job</h3>
              <ul>
                {VALID.map((v) => (
                  <li key={v.t} className={`is-${v.k}`}><span>{v.f}</span><strong>{v.t}</strong><p>{v.d}</p></li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="api" aria-labelledby="fs-api">
          <Ambient media="fs-grid-a" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Foresight-L API · Standalone</p>
              <h2 id="fs-api">A pre-execution action judge for your agents. Shadow first.</h2>
              <p>
                Foresight-L on its own, for any agent stack: it sees each action before it runs and allows, holds or blocks it.
                Built for coding agents and for instructions planted in what the agent reads. Poisoned MCP tool descriptions and harm
                the user asks for are known gaps, listed below. Try every endpoint in our{' '}
                <a href={FORESIGHT_POSTMAN_URL} target="_blank" rel="noopener noreferrer">public Postman collection</a>, or add it to an
                MCP client from the official MCP Registry (<code>io.github.mastyf-ai/foresight</code>).
              </p>
            </header>
            <div className="s-rise"><ApiPlans signedIn={!!session} /></div>
          </div>
        </section>

        <section className="fsn-wl s-amb" id="waitlist" aria-labelledby="fs-wl">
          <Ambient media="fs-receipts-b" />
          <div className="s-wrap fsn-wl__inner">
            <div className="s-rise">
              <p className="kicker">Foresight-L · Guided pilots</p>
              <h2 id="fs-wl">A paid shadow pilot on your own agents.</h2>
              <p>
                Six to eight weeks of Foresight-L 1.7B beside your agents in shadow mode: nothing is blocked, every risky action is
                recorded with its reason and a signed receipt, and you get a written report of what it would have stopped and what it
                would have held by mistake on your own traffic. Fixed fee agreed up front and credited in full to your annual plan.
                Tell us where your agents act; just your email is needed.
              </p>
            </div>
            <div className="s-rise"><Waitlist /></div>
          </div>
        </section>
        <section className="s-section s-section--line s-amb" id="research" aria-labelledby="fs-live">
          <Ambient media="fs-feed-c" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Use it today</p>
              <h2 id="fs-live">In Developer Pro, Team and Enterprise: shadow first, enforce when ready.</h2>
            </header>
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
          <Ambient media="fs-receipts-a" />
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
          <Ambient media="fs-lattice-c" />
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
