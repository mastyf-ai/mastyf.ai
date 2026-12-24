import Link from 'next/link';
import { RazorpayCheckoutButton } from '@/components/billing/RazorpayCheckoutButton';
import { API_MONEY_BACK_DAYS, API_PLAN_ORDER, API_PLANS, formatApiPrice } from '@/lib/billing/foresight-api-plans';
import { FREE_LIMITS } from '@/lib/foresight/accounts';

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n);

const INCLUDED = [
  'Foresight-L 1.7B on every call, before the action runs',
  'Allow, hold or block, a risk level and reasons in plain words',
  'A signed, chained receipt for every decision',
  'Your own rules and site lists; checks for look-alike sites, risky downloads, unsafe code and typo-squatted packages',
  'Starts in shadow mode; you switch on blocking when its results on your traffic satisfy you',
  'Console: live feed, session timelines, shadow report, playground',
];

/** Standalone Foresight-L API plans, positioned as what they are: a pre-execution action judge, shadow first. */
export function ApiPlans({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="fapi">
      <div className="fapi-plans">
        <article className="fapi-plan">
          <span className="fapi-plan__for">Try it on your own agent</span>
          <h3>Free</h3>
          <p className="fapi-plan__price">
            <strong>₹0</strong>
            <span>/ month</span>
          </p>
          <p className="fapi-plan__alt">
            {fmt(FREE_LIMITS.tokensPerMonth)} input tokens a month, up to {fmt(FREE_LIMITS.tokensPerDecision)} per decision
          </p>
          <p className="fapi-plan__dec">
            <b>{fmt(FREE_LIMITS.decisionsPerMonth)}</b> decisions a month
          </p>
          <Link href={signedIn ? '/dashboard/foresight/setup' : `/login?callbackUrl=${encodeURIComponent('/dashboard/foresight/setup')}`} className="btn">
            Get a free key
          </Link>
        </article>
        {API_PLAN_ORDER.map((id, i) => {
          const p = API_PLANS[id];
          return (
            <article key={id} className={`fapi-plan ${i === 1 ? 'is-featured' : ''}`}>
              <span className="fapi-plan__for">{p.forWho}</span>
              <h3>{p.name}</h3>
              <p className="fapi-plan__price">
                <strong>{formatApiPrice(id, 'monthly')}</strong>
                <span>/ month</span>
              </p>
              <p className="fapi-plan__alt">or {formatApiPrice(id, 'yearly')} / year (two months free)</p>
              <p className="fapi-plan__dec">
                <b>{fmt(p.decisions)}</b> decisions a month
              </p>
              <RazorpayCheckoutButton
                plan={id}
                label={`Buy ${p.name}`}
                signedIn={signedIn}
                next="/foresight#api"
                className={`btn ${i === 1 ? 'btn-primary' : ''}`}
              />
            </article>
          );
        })}
        <article className="fapi-plan">
          <span className="fapi-plan__for">Private deployment</span>
          <h3>Enterprise</h3>
          <p className="fapi-plan__price">
            <strong>Custom</strong>
          </p>
          <p className="fapi-plan__alt">Runs in your cloud, sized to your volume</p>
          <p className="fapi-plan__dec">
            <b>Unlimited</b> decisions
          </p>
          <Link href="/pilot?interest=foresight#contact" className="btn">
            Talk to us
          </Link>
        </article>
      </div>

      <div className="fapi-split">
        <div>
          <h3>What every plan includes</h3>
          <ul className="fapi-list">
            {INCLUDED.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>How it fits in</h3>
          <p>
            One HTTPS call before each tool call your agent makes. You send the user&apos;s task, the steps so far with what the
            tools returned, and the action about to run. You get back a verdict, reasons and a receipt, in well under a second.
            The exact request format and your key are in your dashboard after purchase. It also works through Shield, our
            open-source proxy, LiteLLM and Portkey.
          </p>
          <h3>Be clear about what you are buying</h3>
          <ul className="fapi-list fapi-list--honest">
            <li>
              <b>Strongest</b> for coding agents and instructions planted in what the agent reads.
            </li>
            <li>
              <b>Known limits</b> are published with our <a href="/foresight/results#gaps">results</a>: some planted instructions
              still get through, poisoned MCP tool descriptions are only partly stopped, and harmful tasks the user asks for are mostly a content filter&apos;s job.
            </li>
            <li>
              <b>No uptime commitment yet.</b> The hosted API runs on a single server today; we will offer one once there is a
              second.
            </li>
            <li>
              <b>No free version</b> of this model. If it is not for you, ask within {API_MONEY_BACK_DAYS} days of paying and we
              refund you in full.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
