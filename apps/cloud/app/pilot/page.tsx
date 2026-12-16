import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Mail } from 'lucide-react';
import { Ambient } from '@/components/site/Ambient';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { PageHero } from '@/components/site/PageHero';
import { ContactForm } from '@/components/site/ContactForm';
import { Rise } from '@/components/site/Rise';
import { INTEREST_KEYS } from '@/lib/contact';
import { PILOT_CONTACT, PILOT_MAILTO } from '@/lib/product-links';
import { safeAuth } from '@/lib/safe-auth';

export const metadata: Metadata = {
  title: 'Pilot — Mastyf',
  description:
    'A free two-week shadow pilot of Foresight-L on your own AI agents: nothing is blocked, and you get a written report of what it would have stopped and what it would have held by mistake.',
};

const LAYERS = [
  { name: 'Connect', q: 'How does it see your agents?', d: 'One API call around your agent\u2019s tool step, our SDKs (Python, JavaScript), our MCP server, a LiteLLM or Portkey guardrail hook, or the Shield desktop app for Claude Desktop and Cursor. Pick whichever fits your stack.', href: '/foresight#api' },
  { name: 'Foresight-L', q: 'What would this action do?', d: 'Each action is judged before it runs: what you asked for, what the agent has seen, and what the action would actually change. In the pilot it only records its verdicts; nothing waits on it and nothing is blocked.', href: '/foresight' },
  { name: 'Report', q: 'Would it have helped?', d: 'A written report on your own traffic: what it would have stopped, what it would have held by mistake, and a recommended policy if you decide to switch enforcement on.', href: '/foresight/results' },
];

const WEEKS = [
  { w: 'Day 1', t: 'Scope', d: 'A 30-minute call: which agents, which systems they reach, what a good outcome looks like. We agree the success criteria in writing.' },
  { w: 'Weeks 1–2 · free', t: 'Shadow mode', d: 'Every action your agents take is scored and logged with its reason; nothing is blocked. The free weeks use our first, smaller model; Foresight-L 1.7B runs in the paid pilot.' },
  { w: 'End of week 2', t: 'Report', d: 'What it would have caught, what it would have held by mistake on your real traffic, how that compares with the guardrail you use today, and a recommended policy.' },
  { w: 'Weeks 3–10 · optional', t: 'Paid pilot', d: 'Six to eight weeks with Foresight-L 1.7B, calibrated to your tools, with enforcement switched on when you are ready. The fee is credited in full to your annual plan if you continue.' },
];

const GET = [
  'What it would have stopped, and what it would have held by mistake, on your own traffic',
  'A comparison with the guardrail you use today, if you have one',
  'A recommended policy for your tools, ready to switch from shadow to enforce',
  'Signed, tamper-evident decision receipts you can show your team and your auditors',
  'An honest recommendation, including if you do not need us',
];

export default async function PilotPage({ searchParams }: { searchParams: Promise<{ interest?: string }> }) {
  const session = await safeAuth();
  const sp = await searchParams;
  const initial = INTEREST_KEYS[(sp?.interest || '').toLowerCase()] ?? 'Not sure yet';

  return (
    <>
      <Rise />
      <SiteNav session={!!session} overlay />
      <main id="main" className="s-page">
        <PageHero
          media="band-team"
          kicker="Pilot · one programme for the whole platform"
          title={<>A free two-week pilot <em>on your own agents.</em></>}
          lead="Two weeks in shadow mode, free. Nothing is blocked. You get a written report of what Foresight-L would have stopped and what it would have held by mistake, then decide whether to continue with a paid pilot that counts toward your annual plan."
          meta={[{ n: '2 weeks free', l: 'shadow mode on your own agents' }, { n: '1 report', l: 'head to head with your current guardrail' }, { n: '100% credited', l: 'paid-pilot fee comes off your annual plan' }]}
        >
          <a href="#contact" className="sbtn sbtn--primary">Tell us about your agents <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
          <a href={PILOT_MAILTO} className="sbtn sbtn--ghost"><Mail size={16} strokeWidth={1.75} aria-hidden="true" />{PILOT_CONTACT.email}</a>
        </PageHero>

        <section className="s-section s-amb" aria-labelledby="layers-title">
          <Ambient media="amb-docs" strength="soft" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How the products fit together</p>
              <h2 id="layers-title">Connect, judge, report.</h2>
              <p>You do not need to choose up front. The pilot runs all three side by side and tells you which ones your setup needs. Prefer no integration at all? An <Link href="/pricing#foresight-access">Agent Action Audit</Link> runs your exported logs through Foresight-L offline.</p>
            </header>
            <div className="pl-layers">
              {LAYERS.map((l, i) => (
                <Link key={l.name} href={l.href} className="pl-layer s-rise">
                  <span className="pl-layer__n">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{l.name}</h3>
                  <p className="pl-layer__q">{l.q}</p>
                  <p>{l.d}</p>
                  <span className="slink">Learn more <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="weeks-title">
          <Ambient media="amb-clock" />
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How the pilot runs</p>
              <h2 id="weeks-title">Two free weeks, a report, then your call.</h2>
            </header>
            <ol className="s-steps pl-weeks">
              {WEEKS.map((w) => <li key={w.w} className="s-rise"><span className="s-steps__n">{w.w}</span><h3>{w.t}</h3><p>{w.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="s-section s-section--line s-amb" aria-labelledby="get-title">
          <Ambient media="amb-earth" />
          <div className="s-wrap s-split pl-get">
            <div className="s-rise">
              <p className="kicker">What you get</p>
              <h2 id="get-title">What you get at the end.</h2>
            </div>
            <ul className="pl-list s-rise">
              {GET.map((g) => <li key={g}>{g}</li>)}
            </ul>
          </div>
        </section>

        <section id="contact" className="s-section s-section--line s-amb" aria-labelledby="contact-title">
          <Ambient media="amb-support" strength="soft" />
          <div className="s-wrap pl-contact">
            <div className="s-rise">
              <p className="kicker">Start a pilot</p>
              <h2 id="contact-title">Tell us about your agents.</h2>
              <p className="pl-contact__lead">Describe what your agents do and what you want to prove. You will hear back personally, usually within one working day.</p>
              <div className="pl-card">
                <span className="pl-card__label">For pilots</span>
                <strong>{PILOT_CONTACT.name}</strong>
                <span>{PILOT_CONTACT.role}</span>
                <a href={PILOT_MAILTO}>{PILOT_CONTACT.email}</a>
              </div>
            </div>
            <div className="pl-form s-rise"><ContactForm initialInterest={initial} /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
