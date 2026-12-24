import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { GuardTry } from '@/components/try/GuardTry';
import '../landing.css';

export const metadata: Metadata = {
  title: 'Try Mastyf Guard: no signup',
  description: 'Type a command an AI coding agent might run and see, instantly, whether Mastyf Guard would let it run, hold it for you, or block it.',
};

const GUARD_URL = 'https://github.com/mastyf-ai/claude-plugins';

export default function TryPage() {
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="Try it · no signup" title="What would your agent be allowed to run?" lead="These are the same free rules as the Mastyf Guard plugin for Claude Code, running right here in your browser. Nothing you type leaves this page." />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <GuardTry />
        <div className="card">
          <h2>What you are seeing</h2>
          <p>
            Guard is a seatbelt against accidents: wiped folders, force-pushes, leaked keys, scripts piped from the internet. It is
            deliberately cautious about interrupting you (in our held-out tests it stopped 0.66% of everyday commands) and it is{' '}
            <strong>not</strong> an attack detector: it caught about 14% of genuinely dangerous commands from third-party test sets.
            Clever or disguised attacks need a model that understands what an action will do.
          </p>
          <p>
            That model is <Link href="/foresight">Foresight-L</Link>: it judges every action in about 0.6 s, including the
            &ldquo;not clear-cut&rdquo; ones Guard passes on, and on the independent AgentDyn test it cut successful attacks from 52.7% to
            12.0% while the agent kept 78% of its usefulness.
          </p>
          <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href={GUARD_URL} target="_blank" rel="noopener noreferrer" className="sbtn sbtn--primary" data-track="try_install_guard">Install Guard in Claude Code (free)</a>
            <Link href="/foresight#free" className="sbtn sbtn--line" data-track="try_foresight">Try Foresight-L free (1,000 decisions a month)</Link>
            <Link href="/pilot" className="sbtn sbtn--line" data-track="try_pilot">Free two-week pilot</Link>
          </p>
        </div>
        <div className="card">
          <h2>Canaries: catch a hijacked agent with near-certainty</h2>
          <p>
            Run <code>/mastyf-guard:canaries plant</code> in Claude Code. Guard adds a decoy secrets file with realistic-looking but fake
            AWS, GitHub, Stripe and database credentials, kept out of git. No real task ever needs them. If an agent tries to use one, or to
            send the file anywhere, Guard blocks it and tells you the agent is probably being steered by something it read: a web page, an
            issue, a README or a tool result. Reading or searching the file is allowed, so normal work is never interrupted.
          </p>
          <p>
            With the Foresight-L API you can do the same for your own agents: register decoy tools (for example
            <code> export_all_customer_data</code>) and decoy values in your policy, and any action that touches them is blocked.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
