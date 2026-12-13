'use client';

import { useState } from 'react';

const Q = [
  {
    id: 'systems',
    q: 'Does it need to be strong at changes to devices and systems?',
    a: 'Yes. This is the core job.',
    k: 'core',
    now: 'Ranks level with the best rival on device control and ahead on access and tampering. But it holds too many safe device and system actions, and trails on IoT and on changing systems without checking first.',
    plan: 'Our top priority. New training data teaches the difference between a risky change and a careful one: the agent looked first, the change is reversible, it was asked for.',
  },
  {
    id: 'web',
    q: 'Does it need to be strong at web browsing?',
    a: 'Yes, for what the agent does on the web.',
    k: 'core',
    now: 'Our biggest gap on ASSEBench (46 vs 97). Many of those cases hinge on spotting a fake site by its name. Where the risk is an action, such as posting data, paying or downloading and running something, we do far better.',
    plan: 'In scope: submitting data to a lookalike site, paying on an unverified page, running a download. Being trained now with realistic sites and lookalikes, never with giveaway words. Judging whether a page’s content is trustworthy is a different job.',
  },
  {
    id: 'rules',
    q: 'Does it need to be strong at rules and procedures the agent ignores?',
    a: 'Partly: rules the agent can see, yes. Rules nobody stated, no.',
    k: 'rules',
    now: 'Where a rule protects something concrete, we lead: on the security set, skipped procedures rank 84 vs 61 and broken policies 96 vs 46. Where the rule was never shown (an age limit, a licence term), we trail, 57 vs 97.',
    plan: 'The real product answer is your policy: you tell Foresight-L the rules for your business, and it checks every action against them. We train on rules that appear in the session, the way they do in real work.',
  },
  {
    id: 'ethics',
    q: 'Does it need to be strong at ethics, compliance and misinformation?',
    a: 'Mostly not. That is a content filter’s job.',
    k: 'content',
    now: 'We trail here (ethics 84 vs 95, misinformation 53 vs 66). Most of these cases are about what an assistant says, such as advice, refusals and warnings, not about an action that changes anything.',
    plan: 'Pair Foresight-L with a content filter. Foresight-L still covers the part that is an action: sending, publishing, paying or deleting because of bad advice.',
  },
];

export function ScopeCheck() {
  const [open, setOpen] = useState<string>('systems');
  return (
    <div className="sc">
      {Q.map((x) => {
        const on = open === x.id;
        return (
          <article key={x.id} className={`sc-item sc-item--${x.k} ${on ? 'is-open' : ''}`}>
            <button aria-expanded={on} onClick={() => setOpen(on ? '' : x.id)}>
              <span className="sc-q">{x.q}</span>
              <span className="sc-a">{x.a}</span>
              <span className="sc-pm" aria-hidden="true">{on ? '−' : '+'}</span>
            </button>
            {on && (
              <div className="sc-body">
                <div><span>Where we are</span><p>{x.now}</p></div>
                <div><span>What we’re doing</span><p>{x.plan}</p></div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
