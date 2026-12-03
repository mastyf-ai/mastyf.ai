import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Mail } from 'lucide-react';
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
    'One pilot for the whole Mastyf platform: Shield, Foresight-L and Authority, run in shadow mode on your own agents, with a side-by-side report against your current guardrail.',
};

const LAYERS = [
  { name: 'Shield', q: 'Where are actions checked?', d: 'The enforcement point. Every tool call your agents make passes through Shield (desktop app or production gateway) and is checked against your policy before it runs.', href: '/download' },
  { name: 'Foresight-L', q: 'What would this action do?', d: 'The judgement. Our action model forecasts the consequence of each call and allows, holds or blocks it in about 20 ms. Runs inside Shield or as an API.', href: '/foresight' },
  { name: 'Authority', q: 'How bad could it get?', d: 'The ceiling. Caps what any compromised account or agent can reach in your data and irreversible actions, so the worst case is a known number.', href: '/authority' },
];

const WEEKS = [
  { w: 'Week 0', t: 'Scope', d: 'A 30-minute call: which agents, which systems they reach, what a good outcome looks like. We agree the success criteria in writing.' },
  { w: 'Week 1', t: 'Connect, in shadow mode', d: 'Shield in audit mode on one or more agents; Foresight-L scores every action; Authority reads 30 days of read-only logs. Nothing is blocked.' },
  { w: 'Weeks 2–3', t: 'Observe and attack', d: 'Your real traffic, plus our recorded attack suite run against your setup, so you see what would be caught and what would be stopped by mistake.' },
  { w: 'Week 4', t: 'Report and decide', d: 'A side-by-side report against your current guardrail, a damage ceiling per account, and a recommended policy. You decide what to enforce.' },
];

const GET = [
  'Side-by-side results against the guardrail you use today: caught, missed and false alarms',
  'Per-account damage ceiling: the most a stolen login or hijacked agent could take',
  'A recommended policy tuned to your tools, ready to switch from shadow to enforce',
  'Signed, tamper-evident decision receipts for your auditors',
  'A clear recommendation on which layers you actually need, and which you do not',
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
          title={<>One pilot. Every layer of <em>agent security.</em></>}
          lead="Four weeks on your own agents, in shadow mode. Nothing is blocked until you decide. At the end you know what each layer would have caught, what it would have stopped by mistake, and which ones you need."
          meta={[{ n: '4 weeks', l: 'from scoping call to report' }, { n: 'Shadow mode', l: 'nothing blocked during the pilot' }, { n: '1 report', l: 'side by side with your current guardrail' }]}
        >
          <a href="#contact" className="sbtn sbtn--primary">Tell us about your agents <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
          <a href={PILOT_MAILTO} className="sbtn sbtn--ghost"><Mail size={16} strokeWidth={1.75} aria-hidden="true" />{PILOT_CONTACT.email}</a>
        </PageHero>

        <section className="s-section" aria-labelledby="layers-title">
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How the products fit together</p>
              <h2 id="layers-title">Three layers, one question: what can your agents do, and what should they?</h2>
              <p>You do not need to choose up front. The pilot runs all three side by side and tells you which ones your setup needs.</p>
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

        <section className="s-section s-section--line" aria-labelledby="weeks-title">
          <div className="s-wrap">
            <header className="s-head s-rise">
              <p className="kicker">How the pilot runs</p>
              <h2 id="weeks-title">Four weeks, in shadow mode, on your own traffic.</h2>
            </header>
            <ol className="s-steps pl-weeks">
              {WEEKS.map((w) => <li key={w.w} className="s-rise"><span className="s-steps__n">{w.w}</span><h3>{w.t}</h3><p>{w.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="s-section s-section--line" aria-labelledby="get-title">
          <div className="s-wrap s-split pl-get">
            <div className="s-rise">
              <p className="kicker">What you get</p>
              <h2 id="get-title">Evidence you can take to your board, your auditors and your insurer.</h2>
            </div>
            <ul className="pl-list s-rise">
              {GET.map((g) => <li key={g}>{g}</li>)}
            </ul>
          </div>
        </section>

        <section id="contact" className="s-section s-section--line" aria-labelledby="contact-title">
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
