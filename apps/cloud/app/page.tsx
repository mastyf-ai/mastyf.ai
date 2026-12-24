import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight, Download } from 'lucide-react';
import { safeAuth } from '@/lib/safe-auth';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { HoverVideo } from '@/components/site/HoverVideo';
import { Rise } from '@/components/site/Rise';
import { TryFree } from '@/components/foresight/TryFree';
import { MEASURED } from '@/lib/measured';

const GUARD_URL = 'https://github.com/mastyf-ai/claude-plugins';
const PATH = [
  { href: GUARD_URL, ext: true, tag: 'Step 1 · Free', name: 'Mastyf Guard', line: 'A free Claude Code plugin that stops accidental destructive commands (rm -rf on your home folder, force-push to main, disk wipes) before they run. Offline, no account.', media: 'card-shield' },
  { href: '/foresight#free', ext: false, tag: 'Step 2 · Free to start', name: 'Foresight-L', line: 'Our 1.7B model judges every tool call, shell command and API action before it executes, in about 0.6 s. 1,000 decisions a month free, then from ₹1,499/month. Shadow mode first.', media: 'card-foresight' },
  { href: '/pilot', ext: false, tag: 'Step 3 · Two weeks free', name: 'Pilot on your agents', line: 'Shadow mode on your own agents: nothing is blocked, and you get a written report of what would have been stopped and what would have been held by mistake.', media: 'card-gateway' },
];
const MORE = [
  { href: '/shield', name: 'Shield', line: 'Desktop app guarding Claude Desktop and Cursor.' },
  { href: '/docs/how-it-works#components', name: 'Gateway', line: 'Fail-closed proxy for production agents.' },
  { href: '/certified', name: 'Trust', line: 'Security scores for MCP packages.' },
];
const STEPS = [
  { t: 'Your agent proposes', d: 'The model decides to call a tool: read a file, run a command, send a request, move money.' },
  { t: 'Mastyf decides', d: 'The call is checked against your policy before dispatch, and optionally by Foresight-L for its consequence. The model cannot override the decision.' },
  { t: 'Only safe calls execute', d: 'Approved calls reach your files, shell and network. Blocked calls send zero bytes, and every decision is signed.' },
];
const PROOF = [
  { n: '52.7% → 12.0%', l: 'attacks that succeeded on AgentDyn (independent, never trained on), keeping 78% of the agent’s usefulness' },
  { n: '0.10', l: 'actions stopped per 100 everyday ones, on 6,118 real coding-agent actions it had never seen' },
  { n: '66.0%', l: 'of 1,410 risky code runs stopped on RedCode-Exec' },
  { n: MEASURED.foresight.median, l: 'per decision on the shared API (dedicated GPUs: about 85 ms of model time)' },
];

export default async function HomePage() {
  const session = await safeAuth();
  return (
    <>
      <Rise />
      <SiteNav session={!!session} overlay />
      <main id="main" className="s-page">
        <section className="s-hero" aria-labelledby="hero-title">
          <BgVideo src="/media/hero-datacenter.mp4" poster="/media/hero-datacenter.jpg" />
          <div className="s-hero__shade" aria-hidden="true" />
          <div className="s-hero__inner">
            <p className="kicker">Pre-execution checks for AI agents</p>
            <h1 id="hero-title">Stop your AI agents from <em>doing damage</em>.</h1>
            <p className="s-hero__lead">
              Starting with coding agents. Mastyf checks each command, file change and API call before it runs, and
              holds or blocks the dangerous ones. Try our model free on your own agent, or start with the free Claude Code plugin.
            </p>
            <div className="s-hero__actions">
              <a href="#try-free" className="sbtn sbtn--primary" data-track="home_tryfree">Try Foresight-L free <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
              <a href={GUARD_URL} target="_blank" rel="noopener noreferrer" className="sbtn sbtn--ghost" data-track="home_guard"><Download size={16} strokeWidth={2} aria-hidden="true" />Free Claude Code plugin</a>
            </div>
            <div className="s-hero__meta">
              <div><strong>1,000</strong><span>Foresight-L decisions a month, free, no card</span></div>
              <div><strong>{MEASURED.foresight.median}</strong><span>per decision on our shared API (network time on top)</span></div>
              <div><strong>0.10</strong><span>everyday coding-agent actions stopped per 100</span></div>
            </div>
          </div>
          <a href="#why" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section id="try-free" className="s-section s-section--line s-amb" aria-labelledby="tf-title">
          <Ambient media="amb-racks" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Try Foresight-L free</p>
                <h2 id="tf-title">Pick an action. See what Foresight-L decided.</h2>
                <p>Real decisions from our live API, a false alarm included. Then send the same request with your own free key: 1,000 decisions a month, no card.</p>
              </div>
              <Link href="/foresight#free" className="slink">More on the free plan <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
            </header>
            <div className="s-rise"><TryFree signedIn={!!session} /></div>
          </div>
        </section>

        <section id="why" className="s-section s-amb">
          <Ambient media="amb-darkweb" />
          <div className="s-wrap">
            <p className="kicker s-rise">Why it matters</p>
            <p className="s-statement s-rise">
              The model is not the security boundary. <span>One poisoned instruction can turn a helpful agent into one that
              leaks secrets, wipes data or pays a stranger. Mastyf is the boundary.</span>
            </p>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="platform-title">
          <Ambient media="amb-racks" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Start here</p>
                <h2 id="platform-title">Free today, a model when it matters, proof on your own agents</h2>
              </div>
              <Link href="/pricing" className="slink">Pricing <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
            </header>
            <div className="s-cards">
              {PATH.map((p) => {
                const inner = (
                  <>
                    <HoverVideo src={`/media/${p.media}.mp4`} poster={`/media/${p.media}.jpg`} alt="" />
                    <h3 className="s-card__title">{p.name}<ArrowUpRight size={20} strokeWidth={1.5} aria-hidden="true" /></h3>
                    <p><span className="home-tag">{p.tag}</span>{p.line}</p>
                  </>
                );
                return p.ext
                  ? <a key={p.name} href={p.href} target="_blank" rel="noopener noreferrer" className="s-card s-rise" data-track={`home_path_${p.name}`}>{inner}</a>
                  : <Link key={p.name} href={p.href} className="s-card s-rise" data-track={`home_path_${p.name}`}>{inner}</Link>;
              })}
            </div>
            <ul className="home-more">
              {MORE.map((m) => (
                <li key={m.name} className="s-rise"><Link href={m.href}><strong>{m.name}</strong><span>{m.line}</span><ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></Link></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="how-title">
          <Ambient media="amb-typing" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">How it works</p>
                <h2 id="how-title">One boundary between the model and your systems</h2>
              </div>
              <Link href="/docs/how-it-works" className="slink">How enforcement works <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
            </header>
            <ol className="s-steps">
              {STEPS.map((s, i) => (
                <li key={s.t} className="s-rise"><span className="s-steps__n">{String(i + 1).padStart(2, '0')}</span><h3>{s.t}</h3><p>{s.d}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="s-band" aria-labelledby="threat-title">
          <BgVideo src="/media/band-threat.mp4" poster="/media/band-threat.jpg" />
          <div className="s-band__shade" aria-hidden="true" />
          <div className="s-band__inner">
            <p className="kicker">The threat</p>
            <h2 id="threat-title">An attacker doesn’t need your password. Just your agent’s attention.</h2>
            <p>Prompt injection hides instructions in an email, a web page or a tool description. The agent follows them with your permissions. Try it yourself in the Attack Lab.</p>
            <Link href="/attack-lab" className="sbtn sbtn--ghost">Open the Attack Lab <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
          </div>
        </section>

        <section className="s-section s-amb" aria-labelledby="proof-title">
          <Ambient media="amb-gold" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Evidence</p>
                <h2 id="proof-title">Independent tests, weak spots included</h2>
              </div>
              <span className="home-links">
                <Link href="/foresight/results#actions" className="slink">All results <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
                <Link href="/foresight/results#gaps" className="slink">Where it still misses <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
              </span>
            </header>
            <div className="s-numbers s-rise">
              {PROOF.map((p) => <div key={p.l}><strong>{p.n}</strong><span>{p.l}</span></div>)}
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="fl-title">
          <Ambient media="amb-login" strength="soft" />
          <div className="s-wrap s-split">
            <div className="s-split__media s-rise">
              <BgVideo src="/media/foresight-screens.mp4" poster="/media/foresight-screens.jpg" />
            </div>
            <div className="s-rise">
              <p className="kicker">Mastyf Foresight-L 1.7B · Shadow or enforce</p>
              <h2 id="fl-title">See the consequence before your agent acts.</h2>
              <p className="home-copy">
                Our action model, trained by us on what agent actions actually do, on an open pretrained base. It forecasts what a tool
                call would change, where data or money would go and who would gain access, then allows, holds or blocks it
                before it runs. Every workspace gets 1,000 Foresight-L 1.7B decisions a month free; Developer Pro, Team, Enterprise and the API plans include more. It starts in shadow mode,
                recording what it would do, and blocks only once you switch enforcement on.
              </p>
              <div className="s-hero__actions">
                <a href="#try-free" className="sbtn sbtn--primary">Try it free <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
                <Link href="/foresight#api" className="sbtn sbtn--line">See Foresight-L plans</Link>
                <Link href="/foresight" className="sbtn sbtn--line">How Foresight-L works</Link>
              </div>
            </div>
          </div>
        </section>

      </main>
      <SiteFooter />
    </>
  );
}
