import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Check, Download, Minus } from 'lucide-react';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { safeAuth } from '@/lib/safe-auth';
import { Ambient } from '@/components/site/Ambient';
import { BgVideo } from '@/components/site/BgVideo';
import { Rise } from '@/components/site/Rise';
import { ProtectSwitch } from '@/components/shield/ProtectSwitch';
import { CallInspector } from '@/components/shield/CallInspector';
import { ArchitectureMap } from '@/components/shield/ArchitectureMap';
import { AppTour } from '@/components/shield/AppTour';
import { COMPARE, LIMITS } from '@/components/shield/data';
import { SHIELD_PLATFORM_ORDER, SHIELD_PLATFORMS, SHIELD_VERSION, shieldPlatformAvailable } from '@/lib/billing/shield-builds';
import './shield.css';

const PLATFORMS = SHIELD_PLATFORM_ORDER.filter(shieldPlatformAvailable).map((id) => SHIELD_PLATFORMS[id].name);
const PLATFORMS_LABEL = PLATFORMS.length > 1 ? `${PLATFORMS.slice(0, -1).join(', ')} and ${PLATFORMS[PLATFORMS.length - 1]}` : PLATFORMS[0] ?? 'desktop';

export const metadata: Metadata = {
  title: 'Mastyf Shield: every tool call your AI agents make, checked before it runs',
  description:
    'Mastyf Shield is a desktop app that finds Claude Desktop, Claude Code, Cursor, VS Code, Windsurf and Cline on your computer and checks every tool call they make before it runs. A stopped call sends 0 bytes to the tool, and every decision gets a hash-chained receipt.',
  openGraph: {
    title: 'Mastyf Shield',
    description: 'One switch puts a checkpoint between your AI agents and the tools they can use. A stopped call never runs.',
    images: ['/media/page-download.jpg'],
  },
};

const STATS = [
  { n: '0 bytes', l: 'reach the tool when a call is stopped' },
  { n: '~1.5 ms', l: 'policy check per tool call' },
  { n: '6 agents', l: 'protected with one switch' },
  { n: '99.52%', l: 'of AgentDojo attacks stopped with Protocol X' },
];

const STEPS = [
  { t: 'Hold', d: 'The agent proposes a tool call. Shield’s proxy holds it on the agent’s own connection. Nothing has reached the server.' },
  { t: 'Check', d: 'Fast local scans and your policy first, then data-flow labels, the intent auditor, the causal gate and Protocol X.' },
  { t: 'Decide', d: 'A deterministic arbiter allows, holds or blocks. Advice from a model can only take authority away, never add it.' },
  { t: 'Prove', d: 'Allowed calls run and their answers are checked too. Every decision is written to a hash-chained receipt.' },
];

const PRIVACY = [
  ['Stays on your PC', 'Your policy, every scan, the data-flow labels, the receipt ledger, and the words a rule matched (encrypted, like argument snippets).'],
  ['Sent to mastyf.ai', 'Calls for the Protocol X check on paid plans, and licence and update checks. Team workspaces also send one record per call: tool, verdict, rule, timing and one redacted snippet, never the full arguments.'],
  ['Your keys', 'An AI key for Ask Mastyf is encrypted with the operating system’s key store. Your Shield licence lives in Shield’s own files, not in agent settings that get synced and shared.'],
  ['Your device', 'Keys are bound to one device: a copied key and device name do not work on another computer. Updates are checked against the checksum mastyf.ai lists and install only when you click restart.'],
];

export default async function ShieldPage() {
  const session = await safeAuth();
  return (
    <>
      <Rise />
      <SiteNav session={!!session} overlay />
      <main id="main" className="s-page sh-page">
        <section className="s-hero" aria-labelledby="sh-title">
          <BgVideo src="/media/page-download.mp4" poster="/media/page-download.jpg" />
          <div className="s-hero__shade" aria-hidden="true" />
          <div className="s-hero__inner">
            <p className="kicker">Mastyf Shield · Desktop app for {PLATFORMS_LABEL}</p>
            <h1 id="sh-title">Every tool call your agents make, <em>checked</em> before it runs.</h1>
            <p className="s-hero__lead">
              Shield finds the AI agents on your computer and, with one switch, puts a checkpoint between them and every
              tool they can use. A call it stops never runs: not one byte reaches the tool.
            </p>
            <div className="s-hero__actions">
              <Link href="/download" className="sbtn sbtn--primary"><Download size={16} strokeWidth={2} aria-hidden="true" />Download Shield {SHIELD_VERSION}</Link>
              <a href="#inspect" className="sbtn sbtn--ghost">Follow a tool call <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" /></a>
            </div>
            <div className="s-hero__meta">
              {STATS.map((s) => <div key={s.l}><strong>{s.n}</strong><span>{s.l}</span></div>)}
            </div>
          </div>
          <a href="#sh-why" className="s-hero__scroll" aria-label="Scroll down"><ArrowDown size={18} strokeWidth={1.75} /></a>
        </section>

        <section id="sh-why" className="s-section s-amb" aria-labelledby="sh-switch">
          <Ambient media="amb-racks" />
          <div className="s-wrap">
            <p className="kicker s-rise">One switch</p>
            <p className="s-statement s-rise">
              Your agents can already run commands, edit files, query databases and move money. <span>Shield does not
              ask you to change them. It rewires the settings they already have, so every MCP server they start goes
              through a checkpoint first.</span>
            </p>
            <h2 id="sh-switch" className="sh-sr">Turn protection on</h2>
            <div className="sh-gap s-rise"><ProtectSwitch /></div>
          </div>
        </section>

        <section id="inspect" className="s-section s-section--line s-amb" aria-labelledby="sh-inspect">
          <Ambient media="amb-code" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Follow a tool call</p>
              <h2 id="sh-inspect">Seven checks before it runs. One more on what comes back.</h2>
              <p>Pick a call. Watch where it stops, what Shield shows you about why, and which steps never happened.</p>
            </header>
            <div className="s-rise"><CallInspector /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="sh-how">
          <Ambient media="amb-typing" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How it decides</p>
              <h2 id="sh-how">The model proposes. Shield decides.</h2>
              <p>Shield treats the agent as untrusted: it may have read a poisoned web page, a hostile tool description or a booby-trapped file. So the decision sits outside the model, in rules that cannot be talked out of their job.</p>
            </header>
            <ol className="s-steps sh-steps4">
              {STEPS.map((s, i) => <li key={s.t} className="s-rise"><span className="s-steps__n">{String(i + 1).padStart(2, '0')}</span><h3>{s.t}</h3><p>{s.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="s-band" aria-labelledby="sh-band">
          <BgVideo src="/media/band-threat.mp4" poster="/media/band-threat.jpg" />
          <div className="s-band__shade" aria-hidden="true" />
          <div className="s-band__inner">
            <p className="kicker">Fail closed</p>
            <h2 id="sh-band">A blocked call does not run late, or partly. It does not run.</h2>
            <p>When Shield blocks or holds a call, the proxy writes nothing to the server, and the agent is told why. If a check cannot be reached, the call is flagged, not quietly waved through.</p>
            <Link href="/download" className="sbtn sbtn--ghost">Get Shield <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
          </div>
        </section>

        <section className="s-section s-amb" aria-labelledby="sh-arch">
          <Ambient media="amb-earth" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Architecture</p>
              <h2 id="sh-arch">What runs where, and what each part is never allowed to do.</h2>
              <p>Shield is a small set of local services with one job each. The desktop app supervises them; the gateway decides. Select a part.</p>
            </header>
            <div className="s-rise"><ArchitectureMap /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="sh-app">
          <Ambient media="amb-support" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Inside the app</p>
              <h2 id="sh-app">One word for your status. Every decision one click away.</h2>
              <p>Home answers whether you are protected. Activity, Policy, Servers and Ask Mastyf let you see why, change it safely and prove it.</p>
            </header>
            <div className="s-rise"><AppTour /></div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="sh-plans">
          <Ambient media="amb-docs" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-head--split s-rise">
              <div>
                <p className="kicker">Free and Shield</p>
                <h2 id="sh-plans">The open-source core is free. Shield adds the app and the layers that need us.</h2>
              </div>
              <Link href="/pricing" className="slink">Plans and prices <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
            </header>
            <div className="sh-compare s-rise" role="table" aria-label="Free core compared with Shield">
              <div className="sh-compare__row sh-compare__row--head" role="row">
                <span role="columnheader">What you get</span><span role="columnheader">Free</span><span role="columnheader">Shield</span>
              </div>
              {COMPARE.map((c) => (
                <div key={c.what} className="sh-compare__row" role="row">
                  <span role="cell">{c.what}</span>
                  <span role="cell" aria-label={c.free ? 'Included' : 'Not included'}>{c.free ? <Check size={17} strokeWidth={2} aria-hidden="true" /> : <Minus size={17} strokeWidth={1.5} aria-hidden="true" className="sh-no" />}</span>
                  <span role="cell" aria-label="Included"><Check size={17} strokeWidth={2} aria-hidden="true" /></span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="sh-privacy">
          <Ambient media="amb-clock" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Your data</p>
              <h2 id="sh-privacy">What stays on your computer, and what does not.</h2>
            </header>
            <dl className="sh-dl">
              {PRIVACY.map(([t, d]) => <div key={t} className="s-rise"><dt>{t}</dt><dd>{d}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="sh-limits">
          <Ambient media="amb-ink" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">Honest limits</p>
              <h2 id="sh-limits">What it is, and what it is not.</h2>
            </header>
            <dl className="sh-dl">
              {LIMITS.map(([t, d]) => <div key={t} className="s-rise"><dt>{t}</dt><dd>{d}</dd></div>)}
            </dl>
            <div className="s-hero__actions sh-gap s-rise">
              <Link href="/download" className="sbtn sbtn--primary"><Download size={16} strokeWidth={2} aria-hidden="true" />Download Shield</Link>
              <Link href="/pilot?interest=shield#contact" className="sbtn sbtn--line">Run it across a team <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
