import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

const WAYS = [
  {
    tag: 'Free',
    name: 'Start free',
    price: '₹0',
    who: 'Developers using Claude Code or trying Mastyf out.',
    get: ['Mastyf Guard plugin for Claude Code: stops accidental destructive commands, offline, no account', 'Try it in your browser with no signup', 'Open-source rules engine'],
    cta: { label: 'Try it now', href: '/try' },
  },
  {
    tag: 'Self-serve',
    name: 'Foresight-L API',
    price: 'from ₹1,499 / month',
    who: 'Teams whose agents touch real systems: code, cloud, data, payments.',
    get: ['Our model checks every action before it runs', '20,000, 250,000 or 2,000,000 decisions a month', 'Shadow mode first, enforce when ready; signed receipts', 'API, SDKs, MCP server, LiteLLM and Portkey hooks'],
    cta: { label: 'See API plans', href: '#api' },
    featured: true,
  },
  {
    tag: 'Teams and enterprise',
    name: 'Pilot, then a plan that fits',
    price: 'free 2-week pilot',
    who: 'Companies running agents in production.',
    get: ['Two free weeks in shadow mode on your own agents, then a written report', 'Optional paid pilot, credited in full to your annual plan', 'Dedicated GPUs, your own cloud, SSO, tuning to your tools'],
    cta: { label: 'Start a pilot', href: '/pilot' },
  },
];

/** The three ways to buy, at the top of /pricing. Detailed plans follow below. */
export function ThreeWays() {
  return (
    <section className="section three-ways" aria-labelledby="ways-title">
      <h2 id="ways-title" className="sr-only">Three ways to start</h2>
      <div className="three-ways__grid">
        {WAYS.map((w) => (
          <article key={w.name} className={`three-ways__card${w.featured ? ' is-featured' : ''}`}>
            <span className="three-ways__tag">{w.tag}</span>
            <h3>{w.name}</h3>
            <p className="three-ways__price">{w.price}</p>
            <p className="three-ways__who">{w.who}</p>
            <ul>{w.get.map((g) => <li key={g}>{g}</li>)}</ul>
            <Link href={w.cta.href} className={`sbtn ${w.featured ? 'sbtn--primary' : 'sbtn--line'}`} data-track={`pricing_${w.tag.toLowerCase().replace(/\W+/g, '_')}`}>
              {w.cta.label} <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
