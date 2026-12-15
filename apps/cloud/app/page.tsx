import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight, Download } from 'lucide-react';
import { safeAuth } from '@/lib/safe-auth';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { HoverVideo } from '@/components/site/HoverVideo';
import { Rise } from '@/components/site/Rise';

const PLATFORM = [
  { href: '/foresight', tag: 'New · Model', name: 'Foresight-L', line: 'Forecasts what an agent’s next action would do, before it runs. Live now as Foresight-L 1.7B, shadow first.', media: 'card-foresight' },
  { href: '/shield', tag: 'Desktop', name: 'Shield', line: 'Guards local agents like Claude Desktop and Cursor. Windows today; macOS and Linux soon.', media: 'card-shield' },
  { href: '/docs/how-it-works#components', tag: 'Production', name: 'Gateway', line: 'A fail-closed proxy for agents running in production, in audit or enforce mode.', media: 'card-gateway' },
  { href: '/authority', tag: 'Research preview', name: 'Authority', line: 'Every break-in gets a ceiling: the worst case of a compromise becomes a known number.', media: 'card-authority' },
];
const MORE = [
  { href: '/docs/how-it-works#components', name: 'Swarm', line: 'Attack tests for your agents, run in CI.' },
  { href: '/certified', name: 'Trust', line: 'Security scores for the MCP packages your agents install.' },
  { href: '/docs/how-it-works#components', name: 'Control Plane', line: 'Fleet-wide policy, signed audit trails and SSO.' },
];
const STEPS = [
  { t: 'Your agent proposes', d: 'The model decides to call a tool: read a file, run a command, send a request, move money.' },
  { t: 'Mastyf decides', d: 'The call is checked against your policy before dispatch, and optionally by Foresight-L for its consequence. The model cannot override the decision.' },
  { t: 'Only safe calls execute', d: 'Approved calls reach your files, shell and network. Blocked calls send zero bytes, and every decision is signed.' },
];
const PROOF = [
  { n: '99.52%', l: 'Shield with Protocol X: AgentDojo attacks stopped (Guard paper)' },
  { n: '98.43%', l: 'Shield guard: InjecAgent attacks stopped (Guard paper)' },
  { n: '1.7B', l: 'parameter Foresight-L, live in shadow or enforce mode' },
  { n: '0 bytes', l: 'reach a tool when a call is blocked' },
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
            <p className="kicker">AI agent security · open source</p>
            <h1 id="hero-title">Your agents can act. <em>Mastyf</em> decides what runs.</h1>
            <p className="s-hero__lead">
              AI agents now send emails, move money and change production systems. Mastyf sits between the model and
              your infrastructure, and stops unsafe actions before they execute.
            </p>
            <div className="s-hero__actions">
              <Link href="/download" className="sbtn sbtn--primary"><Download size={16} strokeWidth={2} aria-hidden="true" />Download Shield</Link>
              <Link href="/foresight" className="sbtn sbtn--ghost">Meet Foresight-L <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
            </div>
            <div className="s-hero__meta">
              <div><strong>~1.5 ms</strong><span>policy check per tool call</span></div>
              <div><strong>~85 ms</strong><span>Foresight-L model time per decision on one GPU (network and API overhead on top)</span></div>
              <div><strong>AGPL-3.0</strong><span>open-source core</span></div>
            </div>
          </div>
          <a href="#why" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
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
                <p className="kicker">Platform</p>
                <h2 id="platform-title">One policy, wherever your agents run</h2>
              </div>
              <Link href="/docs/how-it-works#components" className="slink">Compare the components <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
            </header>
            <div className="s-cards s-cards--4">
              {PLATFORM.map((p) => (
                <Link key={p.name} href={p.href} className="s-card s-rise">
                  <HoverVideo src={`/media/${p.media}.mp4`} poster={`/media/${p.media}.jpg`} alt="" />
                  <h3 className="s-card__title">{p.name}<ArrowUpRight size={20} strokeWidth={1.5} aria-hidden="true" /></h3>
                  <p><span className="home-tag">{p.tag}</span>{p.line}</p>
                </Link>
              ))}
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
                <h2 id="proof-title">Measured, with the method published</h2>
              </div>
              <span className="home-links">
                <Link href="/docs/performance#benchmarks" className="slink">Benchmarks <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
                <Link href="/research" className="slink">Read the paper <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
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
                before it runs. Foresight-L 1.7B comes with Developer Pro, Team and Enterprise. It starts in shadow mode,
                recording what it would do, and blocks only once you switch enforcement on.
              </p>
              <div className="s-hero__actions">
                <Link href="/foresight#api" className="sbtn sbtn--primary">See Foresight-L plans <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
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
