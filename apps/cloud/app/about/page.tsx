import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';
import '../landing.css';

export const metadata: Metadata = {
  title: 'About Mastyf',
  description: 'Who builds Mastyf, what we are building, where we are, and what we will not claim.',
};

export default function AboutPage() {
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="About" title="We stop AI agents from doing damage." lead="Mastyf checks what an AI agent is about to do, before it runs, and holds or blocks the risky actions." />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <div className="card">
          <h2>What we build</h2>
          <p>
            AI agents now run shell commands, change cloud resources, call APIs and move money. Most safety tools read
            what an agent says or review logs afterwards. Mastyf looks at the next action itself, before it executes:
            our own model, <Link href="/foresight">Foresight-L</Link>, judges each action before it runs (free for 1,000 decisions a month), and the free{' '}
            <a href="https://github.com/mastyf-ai/claude-plugins" target="_blank" rel="noopener noreferrer">Mastyf Guard</a>{' '}
            plugin stops accidental destructive commands in Claude Code.
          </p>
          <h2>Where we are</h2>
          <p>
            Mastyf is an early, founder-led company based in India, started by Rudraneel Das. We are pre-revenue and are
            working with our first design partners. We publish our test results, including where we lose, on the{' '}
            <Link href="/foresight">Foresight-L page</Link>, and we will not claim customers, partners or certifications we do not have.
          </p>
          <h2>How we work</h2>
          <ul>
            <li>Shadow mode first: we show what would have been stopped before anything is blocked.</li>
            <li>Honest numbers: independent benchmarks with pass rules written before the run.</li>
            <li>Your data stays yours: decisions are logged without the action content unless you opt in. See <Link href="/data">data and retention</Link>.</li>
          </ul>
          <h2>Contact</h2>
          <p>
            Email <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>. For pilots, see the <Link href="/pilot">pilot programme</Link>; system
            health is on the <Link href="/status">status page</Link>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
