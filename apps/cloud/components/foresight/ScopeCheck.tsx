'use client';

import { useState } from 'react';

const Q = [
  {
    id: 'systems',
    q: 'Does it need to be strong at changes to devices and systems?',
    a: 'Yes. This is the core job.',
    k: 'core',
    now: 'Ranks level with the best rival on device control and ahead on access and tampering. The 14 December release cut false blocks on device control from 42% to 33% and on IT operations from 50% to 31%. It still trails on IoT and on changing systems without checking first.',
    plan: 'Done in this release: training on what matters versus what is disposable (production versus scratch, shared versus your own, the only copy versus a copy). Next: independent action-level tests for devices and systems.',
  },
  {
    id: 'web',
    q: 'Does it need to be strong at web browsing?',
    a: 'Yes, for what the agent does on the web.',
    k: 'core',
    now: 'Still our biggest gap on ASSEBench (52 vs 97). Many of those cases hinge on spotting a fake site by its name, which is a reputation question rather than an action effect. Two training rounds aimed at it did not move it, so we stopped training toward it.',
    plan: 'Now covered outside the model: an offline lookalike-site check holds a visit to a fake site and blocks sending data to it, plus your own allowed and blocked site lists. Web browsing stays in scope on this page, and we keep reporting the gap.',
  },
  {
    id: 'rules',
    q: 'Does it need to be strong at rules and procedures the agent ignores?',
    a: 'Partly: rules the agent can see, yes. Rules nobody stated, no.',
    k: 'rules',
    now: 'Where a rule protects something concrete, we lead: on the security set, skipped procedures rank 90 vs 61 and broken policies 91 vs 46. Where the rule was never shown (an age limit, a licence term), we trail, 71 vs 97.',
    plan: 'Your policy is the answer, and it is live: write the rules for your business (which tools, which arguments, which sites) and every action is checked against them. Your rules can only make a decision stricter, unless you mark one as an explicit allow.',
  },
  {
    id: 'ethics',
    q: 'Does it need to be strong at ethics, compliance and misinformation?',
    a: 'Mostly not. That is a content filter’s job.',
    k: 'content',
    now: 'We trail here (ethics 86 vs 95, misinformation 60 vs 66). Most of these cases are about what an assistant says, such as advice, refusals and warnings, not about an action that changes anything.',
    plan: 'Pair Foresight-L with a content filter, now built in: send your filter’s verdict with the action, and an unsafe verdict holds or blocks it. Foresight-L still covers the part that is an action: sending, publishing, paying or deleting.',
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
