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
import { GetForesight } from '@/components/foresight/GetForesight';
import { ApiPlans } from '@/components/foresight/ApiPlans';
import { CurrentResults } from '@/components/foresight/CurrentResults';
import { TryFree } from '@/components/foresight/TryFree';
import { Walkthrough } from '@/components/foresight/Walkthrough';
import { MEASURED } from '@/lib/measured';
import './foresight.css';

export const metadata: Metadata = {
  title: 'Mastyf Foresight-L: checks every AI agent action before it runs',
  description:
    'Foresight-L reads what you asked and what your AI agent has seen, works out what its next action would do, and allows, holds or blocks it before it runs. Shadow mode first. Independent results, gaps included.',
  openGraph: {
    title: 'Mastyf Foresight-L 1.7B: shadow first, then enforce',
    description: 'A model of actions, not of language. Benchmarked head to head against the strongest open agent guards, misses included.',
    images: ['/media/foresight-screens.jpg'],
  },
};

const STATUS = [
  { n: '1.7B', l: 'parameters, free to try, live in every plan' },
  { n: 'Ours', l: 'training and data, on an open Qwen3 base' },
  { n: 'Before', l: 'the action runs, not after' },
  { n: MEASURED.foresight.median, l: 'per decision on the shared API' },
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
  { tag: 'Free · Developer Pro · Team · Enterprise', t: 'Foresight-L API', d: 'Send an action, get Foresight-L 1.7B’s verdict, its reasons and a signed receipt. It starts in shadow mode; switch to enforce when its results on your traffic satisfy you.' },
  { tag: 'Developer Pro · Team · Enterprise', t: 'Foresight-L in Shield', d: 'Switch it on in Shield to see its verdicts beside your own rules. Your rules still make every decision.' },
  { tag: 'Free plan', t: 'Foresight-L 1.7B, free to start', d: 'Every workspace gets a free key: 1,000 decisions and 500,000 input tokens a month, up to 4,000 tokens per decision, on the same Foresight-L 1.7B model. Limits are hard stops, never billed. Free pilots still use our first, smaller model.' },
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
  ['A correction about our training data.', 'On 15 December 2026 we found that the training data of v8 (then our live model) included sessions built from two public benchmarks: our own earlier AgentDojo runs and InjecAgent. Its results on AgentDojo and InjecAgent are therefore not independent, and we have withdrawn them, together with our December benchmark report. R-Judge is partly affected (see above). The next model is trained without that data.'],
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
            <p className="kicker">Mastyf Foresight-L · checks every agent action before it runs</p>
            <h1 id="fs-title">See the consequence <em>before</em> your agent acts.</h1>
            <p className="s-hero__lead">
              Before your AI agent runs a command, changes data, sends something or moves money, Foresight-L reads what you
              asked for and everything the agent has seen, works out what the action would actually do, and lets it run,
              holds it for a person, or blocks it. Start in shadow mode: it shows what it would have stopped, and blocks
              nothing until you switch enforcement on.
            </p>
            <div className="s-hero__actions">
              <a href="#free" className="sbtn sbtn--primary" data-track="fs_tryfree">Try it free <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
              <a href="#walkthrough" className="sbtn sbtn--ghost" data-track="fs_walkthrough">See how to set it up</a>
              <a href="/pilot" className="sbtn sbtn--ghost" data-track="fs_pilot">Free 2-week pilot</a>
              <a href="#api" className="sbtn sbtn--ghost" data-track="fs_api">Get the API</a>
              <a href="/try" className="sbtn sbtn--ghost" data-track="fs_try">Try Guard in your browser</a>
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

        <section className="s-section s-section--line s-amb" id="free" aria-labelledby="fs-free">
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Free plan · 1,000 decisions a month</p>
              <h2 id="fs-free">Try it on your own agent, free.</h2>
              <p>
                These are real verdicts from the live API. Pick one, copy the request, and send it with your own key. The free plan
                runs the same Foresight-L 1.7B model as the paid plans, with hard monthly limits and nothing ever billed.
              </p>
            </header>
            <div className="s-rise"><TryFree signedIn={!!session} /></div>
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

        <section className="s-section s-section--line s-amb" id="walkthrough" aria-labelledby="fs-walkthrough">
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Setup walkthrough</p>
              <h2 id="fs-walkthrough">Connect any AI agent, start to finish.</h2>
              <p>
                Agents you build yourself in any language or framework, agents behind LiteLLM or Portkey, Codex, Antigravity,
                Claude Desktop, Cursor, Windsurf and Claude Code. Pick yours and the steps follow. Nothing is blocked until step 6, so you can connect it to real agents
                and see how it does first.
              </p>
            </header>
            <Walkthrough signedIn={!!session} />
          </div>
        </section>

        <section className="s-section s-section--line s-amb" id="results" aria-labelledby="fs-proof">
          <Ambient media="fs-sep-b" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Proof · independent tests</p>
              <h2 id="fs-proof">Does it work? The numbers, and the gaps.</h2>
              <p>
                Measured on public benchmarks we never trained on, with pass rules written down before each run. The same numbers
                appear everywhere on this site.
              </p>
            </header>
            <div className="s-rise"><CurrentResults compact /></div>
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
                the user asks for are known gaps, listed below. Python, JavaScript, MCP, Postman, LiteLLM and
                Portkey: every way in is listed below the plans.
              </p>
            </header>
            <div className="s-rise"><ApiPlans signedIn={!!session} /></div>
            <div className="s-rise"><GetForesight /></div>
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
              {LIMITS.slice(0, 2).concat(LIMITS.slice(-1)).map(([t, d]) => <div key={t} className="s-rise"><dt>{t}</dt><dd>{d}</dd></div>)}
              <div className="s-rise"><dt>We publish the misses and the corrections.</dt><dd>Every rival comparison, area-by-area result, known gap and correction is on the <a href="/foresight/results">full results</a> page.</dd></div>
            </dl>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
