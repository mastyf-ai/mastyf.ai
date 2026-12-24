import Link from 'next/link';
import { ArrowRight, Check, Minus } from 'lucide-react';
import { formatPlanPrice } from '@/lib/billing/plans';
import { Ambient } from '@/components/site/Ambient';

/** "Which plan is right for me?" — three plain-language starting points, above the plan cards. */
export function PlanChooser() {
  const paths = [
    { who: 'I use AI agents myself', what: 'Claude Desktop, Cursor or Windsurf on my own machine, touching real code and data.', plan: 'Developer Pro', price: `from ${formatPlanPrice('developer', 'monthly', true)}/month`, href: '#pricing' },
    { who: 'My team builds or ships agents', what: 'Several people, shared policies, attack tests before each release, audit logs.', plan: 'Team', price: `${formatPlanPrice('team')}/month`, href: '#pricing' },
    { who: 'We run agents in production', what: 'Foresight-L, Authority, private deployment or regulated data. Start without risk.', plan: 'Audit or free pilot', price: 'see below', href: '#foresight-access' },
  ];
  return (
    <section className="pr-choose s-wrap s-amb" aria-labelledby="pr-choose-title">
      <Ambient media="amb-gold" strength="soft" />
      <h2 id="pr-choose-title" className="pr-h2">Which plan is right for me?</h2>
      <div className="pr-choose__grid">
        {paths.map((p) => (
          <a key={p.who} href={p.href} className="pr-choose__card">
            <span className="pr-choose__who">{p.who}</span>
            <span className="pr-choose__what">{p.what}</span>
            <span className="pr-choose__plan">{p.plan} <em>{p.price}</em></span>
            <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" className="pr-choose__go" />
          </a>
        ))}
      </div>
    </section>
  );
}

type Cell = true | false | string;
const ROWS: { name: string; what: string; href: string; cells: [Cell, Cell, Cell, Cell] }[] = [
  { name: 'Gateway + policy engine', what: 'Checks every tool call against your rules before it runs', href: '/docs/how-it-works#components', cells: ['Self-hosted', true, true, true] },
  { name: 'Shield desktop app', what: 'Protects local agents with no code changes', href: '/download', cells: [false, true, true, true] },
  { name: 'Protocol X', what: 'Our model that spots hijacked tool calls and poisoned results', href: '/protocol-x', cells: [false, true, true, true] },
  { name: 'Control Plane', what: 'Shared policies, roles, fleet view, signed audit logs', href: '/docs/how-it-works#components', cells: [false, false, true, true] },
  { name: 'Compliance evidence pack', what: 'EU AI Act, DPDP, RBI FREE-AI, CERT-In and SOC 2, provision by provision, for every machine', href: '/docs/compliance', cells: ['One machine (CLI)', 'One machine (CLI)', 'Whole workspace', 'Whole workspace'] },
  { name: 'Swarm attack tests', what: 'Recorded attacks run against your agents in CI', href: '/docs/how-it-works#components', cells: ['Community fixtures', false, true, true] },
  { name: 'Foresight-L', what: 'Forecasts what each action would do and allows, holds or blocks it. Paid plans start in shadow mode and switch to enforce when ready', href: '/foresight', cells: ['200 shadow verdicts a month (first, smaller model)', '5,000 Foresight-L 1.7B decisions a month', '250,000 Foresight-L 1.7B decisions a month', 'Unlimited, dedicated GPU'] },
  { name: 'Authority', what: 'Caps the damage any compromised account or agent can do', href: '/authority', cells: ['Open source', false, false, true] },
  { name: 'Private deployment', what: 'In your own cloud account or on-premises', href: '/pilot?interest=enterprise#contact', cells: [true, false, false, true] },
];

/** Product-by-plan matrix: what each plan actually includes. */
export function ProductMatrix() {
  const cols = ['Community', 'Developer Pro', 'Team', 'Enterprise'];
  const show = (c: Cell) => c === true ? <Check size={17} strokeWidth={2} aria-label="Included" /> : c === false ? <Minus size={15} strokeWidth={1.5} aria-label="Not included" className="pr-no" /> : <span className="pr-note">{c}</span>;
  return (
    <section className="s-wrap pr-matrix s-amb" id="whats-included" aria-labelledby="pr-matrix-title">
      <Ambient media="amb-office" strength="soft" />
      <h2 id="pr-matrix-title" className="pr-h2">What&rsquo;s in each plan</h2>
      <div className="pr-matrix__scroll">
        <table>
          <thead><tr><th scope="col">Product</th>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.name}>
                <th scope="row"><Link href={r.href}>{r.name}</Link><span>{r.what}</span></th>
                {r.cells.map((c, i) => <td key={i}>{show(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** How to get Foresight-L and Authority today: audit, pilot, API beta, enterprise. */
export function ForesightOffers() {
  const offers = [
    {
      tag: 'Fastest start', name: 'Agent Action Audit', price: 'Fixed fee', unit: 'quoted upfront for your scope, before you commit',
      get: ['You export 2–4 weeks of your agents’ tool-call logs', 'We run them through Foresight-L offline, under NDA', 'Report: risky actions your agents actually took', 'What your current guardrail missed, and projected false alarms', 'No integration, no security review, no production risk'],
      cta: 'Book an audit', href: '/pilot?interest=audit#contact',
    },
    {
      tag: 'Most popular', name: 'Pilot', price: 'Free for 2 weeks', unit: 'then a paid pilot, credited to your annual plan',
      get: ['Foresight-L, Shield and Authority on your own agents', 'Shadow mode: everything is logged, nothing is blocked', 'Head-to-head report against your current guardrail', 'Runs on a 2-CPU server: 0.4–1 s per decision, low throughput', 'Optional paid pilot of 6–8 weeks', 'What you pay for the pilot comes off the annual contract'],
      cta: 'Start a free pilot', href: '/pilot?interest=pilot#contact', featured: true,
    },
    {
      tag: 'Foresight-L 1.7B', name: 'Foresight-L API', price: 'From ₹1,499 a month', unit: 'Standalone: 20,000, 250,000 or 2,000,000 decisions a month. Also included in Developer Pro (5,000) and Team (250,000)',
      get: ['One API call before each tool call: allow, hold or block, a risk level and a short reason', 'Signed, hash-chained receipt for every decision, verifiable offline', 'Starts in shadow mode; you switch on enforcement when its results on your traffic satisfy you', 'Your own rules, site lists and content-filter verdicts on top', 'Works with the open-source proxy, Shield, LiteLLM and Portkey'],
      cta: 'See the API plans', href: '/foresight#api',
    },
  ];
  return (
    <section className="s-wrap pr-offers s-amb" id="foresight-access" aria-labelledby="pr-offers-title">
      <Ambient media="amb-goldp" strength="soft" />
      <header className="pr-offers__head">
        <p className="kicker">Foresight-L and Authority</p>
        <h2 id="pr-offers-title" className="pr-h2">How to get Foresight-L and Authority</h2>
        <p>Foresight-L 1.7B comes with Developer Pro, Team and Enterprise. It starts in shadow mode, showing what it would do, and blocks only once you switch enforcement on. Every workspace can also try it free: 1,000 decisions and 500,000 input tokens a month, at most 4,000 tokens per decision, with hard stops instead of overage charges. Free pilots use our first, smaller model. Authority, dedicated GPUs and tuning to your own tools are part of <a href="#pricing">Enterprise</a>; start with an audit or a free pilot. You never handle model weights.</p>
      </header>
      <div className="pr-offers__grid">
        {offers.map((o) => (
          <article key={o.name} className={`pr-offer${o.featured ? ' pr-offer--featured' : ''}`}>
            <span className="pr-offer__tag">{o.tag}</span>
            <h3>{o.name}</h3>
            <p className="pr-offer__price">{o.price}</p>
            <p className="pr-offer__unit">{o.unit}</p>
            <ul>{o.get.map((g) => <li key={g}><Check size={15} strokeWidth={2} aria-hidden="true" />{g}</li>)}</ul>
            <Link href={o.href} className={`sbtn ${o.featured ? 'sbtn--primary' : 'sbtn--line'}`}>{o.cta} <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
          </article>
        ))}
      </div>
    </section>
  );
}

const FAQ = [
  ['Is Foresight-L included in Developer Pro or Team?', 'Yes. Every workspace also gets 1,000 Foresight-L 1.7B decisions a month free (500,000 input tokens, hard limits, never billed). Developer Pro includes 5,000 decisions a month and Team 250,000; the standalone Foresight-L API plans give 20,000, 250,000 or 2,000,000 without Shield. Every workspace starts in shadow mode: it shows what it would have allowed, held or blocked and why, and blocks nothing. When its results on your traffic satisfy you, a workspace admin switches on enforcement in the dashboard; only clear-cut harm is then blocked outright, and the rest is held for a person. The key appears under Foresight-L in your dashboard as soon as the payment goes through, and the Shield app can fetch it by itself. The free plan does not include Foresight-L 1.7B: switching on shadow verdicts there (mastyf-ai shadow on) has our first, smaller model judge up to 200 of your allowed calls a month after the fact, on the redacted activity you upload, and show what it would have blocked and why; it never blocks anything.'],
  ['What do I get with the free pilot?', 'Two weeks of Shield, Authority and our first Foresight model on your own agents in shadow mode (Foresight-L 1.7B is on the free plan and the paid plans), then a written head-to-head report against your current guardrail. Nothing is blocked and there is no charge. If you continue, a paid pilot follows and its fee is credited to your annual contract.'],
  ['How fast is a decision?', 'About 0.6 s per decision on the shared API (server time, measured on live calls in December 2026), plus network time to our servers in the US. Enterprise runs on dedicated GPUs at about 85 ms of model time per decision, or in your own cloud account.'],
  ['Does our data leave our control?', 'For an audit, the logs you export are processed offline under NDA. With the API, decisions are logged without the payload unless you opt in, and Enterprise can run in your own cloud account.'],
  ['Do we get the model?', 'No. Foresight-L is served by us, or in a licence-keyed private deployment for Enterprise. Adapting it to your tools and policies is a managed service we run on our side.'],
  ['How do I pay?', 'Developer Pro and Team are paid in rupees through Razorpay (UPI, cards, netbanking), and your licence key appears right after payment. Audits, pilots and Enterprise are invoiced.'],
];

export function PricingFaq() {
  return (
    <section className="s-wrap pr-faq s-amb" aria-labelledby="pr-faq-title">
      <Ambient media="amb-gold" strength="soft" />
      <h2 id="pr-faq-title" className="pr-h2">Questions about pricing</h2>
      {FAQ.map(([q, a]) => (
        <details key={q}><summary>{q}</summary><p>{a}</p></details>
      ))}
    </section>
  );
}
