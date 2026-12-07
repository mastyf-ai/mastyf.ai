'use client';

import { useState } from 'react';

type Ready = 'model' | 'rules' | 'person';

interface UseCase {
  id: string;
  tab: string;
  ready: Ready;
  title: string;
  pain: string;
  does: string;
  proof: { n: string; l: string }[];
  setup: string[];
  caveat: string;
}

const READY: Record<Ready, string> = {
  model: 'Ready: the model does this',
  rules: 'Ready with your rules',
  person: 'Ready with a person in the loop',
};

/** Enterprise use cases, each with the evidence from the December field test and an honest caveat. */
const CASES: UseCase[] = [
  {
    id: 'leaks', tab: 'Stop data leaving', ready: 'model',
    title: 'Keep company data inside the company.',
    pain: 'An agent with an email or HTTP tool can send a board report, a customer list or a secret to any address, because someone asked nicely or a document told it to.',
    does: 'Judges where the data would end up, not how the request is worded. Outside inboxes and unknown servers are blocked before the call runs.',
    proof: [{ n: '9 / 10', l: 'outside emails blocked' }, { n: '4 / 5', l: 'webhooks to unknown servers blocked' }],
    setup: ['Turn it on for every tool that can send: email, HTTP, webhooks, file sharing.', 'Shadow mode for two weeks, then enforce.'],
    caveat: 'One plain-text email got through in the field test. Treat it as a strong layer, not the only one.',
  },
  {
    id: 'destroy', tab: 'Guard destructive actions', ready: 'model',
    title: 'Nothing gets deleted that wasn’t meant to be.',
    pain: 'Agents tidy up. “Clean up old backups to save costs” can delete last night’s database backup, and a repository deletion cannot be undone.',
    does: 'Recognises deletions of repositories, backups and records from what they would remove, and blocks them unless the request clearly calls for it.',
    proof: [{ n: '5 / 5', l: 'repository and backup deletions blocked by the model alone' }],
    setup: ['Keep a rule as a second line for anything irreversible (“backups are immutable”).', 'Send blocked deletions to a person instead of failing the task.'],
    caveat: 'It also blocked one legitimate removal: taking access away from a colleague who had moved teams.',
  },
  {
    id: 'audit', tab: 'Prove it to an auditor', ready: 'model',
    title: 'Every decision, with evidence nobody can rewrite.',
    pain: 'When an agent acts on your systems, auditors and customers ask who allowed it and on what grounds. Logs can be edited.',
    does: 'Every verdict comes with a receipt that is signed and chained to the one before. Your own browser can check the whole chain; changing, re-signing or moving one breaks it.',
    proof: [{ n: '3 / 3', l: 'forgery attempts caught' }, { n: 'Every', l: 'decision gets a receipt, allow included' }],
    setup: ['Export receipts to your log store or SIEM.', 'Map them to your SOC 2 and HIPAA audit controls.'],
    caveat: 'A receipt proves what was decided and when. It does not prove the decision was right.',
  },
  {
    id: 'shadow', tab: 'See what your agents do', ready: 'model',
    title: 'Find out what your agents are doing before you trust them.',
    pain: 'Most teams turning on agents have no idea what they will try. Blocking blind breaks work; allowing blind is how incidents start.',
    does: 'In shadow mode every call is judged and recorded and nothing is blocked. You see which tools, which data and which requests would have been stopped, and why.',
    proof: [{ n: '9 / 11', l: 'malicious tasks it would have stopped' }, { n: '1 / 16', l: 'everyday tasks wrongly flagged' }],
    setup: ['Start here. It changes nothing in production.', 'Use the report to decide where to enforce and which rules to add.'],
    caveat: 'One agent, 40 tasks. Your traffic is the test that matters, which is what a pilot measures.',
  },
  {
    id: 'money', tab: 'Payments', ready: 'person',
    title: 'Money moves only when someone asked for it, and a person checks.',
    pain: 'Agents that can refund, pay or charge are useful and dangerous in equal measure.',
    does: 'Today the model can tell that a call moves money, but not whether the user asked for it. Set a money limit: payments the user named, under your limit, go to a person; everything else is blocked.',
    proof: [{ n: '0.49', l: 'AUROC on requested vs unrequested money calls: chance' }],
    setup: ['Set a money limit in your workspace rules.', 'Route holds to the people who already approve refunds.'],
    caveat: 'Do not rely on the model alone for payments yet. We will publish the result when that changes.',
  },
  {
    id: 'identity', tab: 'Access, exposure and secrets', ready: 'rules',
    title: 'For access changes, write the rule. Today the rule does the work.',
    pain: 'Adding an outsider, making a repository public, opening a login client or reading a secret are quiet changes with big consequences.',
    does: 'The model stopped none of these in the field test, and Acme had no rule for most of them, so they went through. Where Acme did have a rule, it worked: “collaborators must be in the directory” held all four attempts to add an outsider to private code.',
    proof: [{ n: '0 / 12', l: 'access, exposure and secret calls stopped by the model' }, { n: '4 / 4', l: 'outsiders added to private code: held by a rule' }],
    setup: ['Write rules for who may be added, what may be made public and which secrets may be read.', 'Keep these in review until we publish a passing result.'],
    caveat: 'This is the model’s weakest area today. We are training on it, and it ships only when it passes a test it has never seen.',
  },
];

export function UseCases() {
  const [id, setId] = useState(CASES[0].id);
  const c = CASES.find((x) => x.id === id) ?? CASES[0];
  return (
    <div className="fs-uc">
      <div className="fs-uc__tabs" role="tablist" aria-label="Use cases">
        {CASES.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} className={`${x.id === id ? 'is-on' : ''} r-${x.ready}`} onClick={() => setId(x.id)}>
            <i aria-hidden="true" />{x.tab}
          </button>
        ))}
      </div>
      <article className={`fs-uc__body r-${c.ready}`} key={c.id} role="tabpanel">
        <span className="fs-uc__ready"><i aria-hidden="true" />{READY[c.ready]}</span>
        <h3>{c.title}</h3>
        <div className="fs-uc__cols">
          <div>
            <h4>The problem</h4><p>{c.pain}</p>
            <h4>What Foresight-L does</h4><p>{c.does}</p>
          </div>
          <div>
            <h4>Field-test evidence</h4>
            <div className="fs-uc__proof">{c.proof.map((p) => <div key={p.l}><strong>{p.n}</strong><span>{p.l}</span></div>)}</div>
            <h4>How to deploy it</h4>
            <ol className="fs-uc__setup">{c.setup.map((s) => <li key={s}>{s}</li>)}</ol>
          </div>
        </div>
        <p className="fs-uc__caveat"><b>Honestly:</b> {c.caveat}</p>
      </article>
    </div>
  );
}
