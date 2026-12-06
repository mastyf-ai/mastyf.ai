// GENERATED from src/growth/compliance/frameworks.ts by scripts/sync-compliance.mjs. Edit the source, then re-run.
/**
 * Provisions of AI and cyber-security rules that touch AI agents acting through tools, each mapped
 * to the evidence a Mastyf deployment records. Citations are to the provision itself; obligations
 * are summarised in plain language. This is an evidence map for an auditor's conversation, not legal
 * advice: whether a provision applies (and to whom) depends on the organisation and the use case.
 */
import type { ComplianceEvidence } from './types';

export type FrameworkId = 'eu-ai-act' | 'dpdp' | 'rbi-free-ai' | 'cert-in' | 'soc2';
export type Status = 'evidenced' | 'partial' | 'gap' | 'organisational';

export interface Assessment {
  status: Status;
  /** What the evidence shows (this machine, or the whole workspace). */
  finding: string;
  /** What to do to close the gap, when there is one. */
  action?: string;
}

export interface Provision {
  id: string;
  citation: string;
  title: string;
  obligation: string;
  assess: (e: ComplianceEvidence) => Assessment;
}

export interface Framework {
  id: FrameworkId;
  name: string;
  instrument: string;
  scope: string;
  provisions: Provision[];
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Logs kept long enough? `need` in days. */
function retention(e: ComplianceEvidence, need: number, label: string): Assessment {
  if (!e.log.available) {
    return { status: 'gap', finding: `No decision log ${e.scope.kind === 'machine' ? 'on this machine' : 'in this workspace'} yet.`, action: 'Protect your agents (mastyf-ai connect, or Shield) so every tool call is checked and logged.' };
  }
  const setting = e.scope.kind === 'machine' ? `MASTYF_AI_RETENTION_DAYS=${e.retentionDays}` : 'kept by mastyf.ai on your plan';
  if (e.retentionDays < need) {
    return {
      status: 'gap',
      finding: `The decision log is kept ${days(e.retentionDays)} (${setting}); ${label} needs ${days(need)}. ${e.log.total.toLocaleString('en-US')} calls logged since ${e.log.oldest?.slice(0, 10)}.`,
      action: `Set MASTYF_AI_RETENTION_DAYS=${need} (or more) wherever the proxy runs, or keep exported logs for ${days(need)}.`,
    };
  }
  return {
    status: e.log.spanDays >= need ? 'evidenced' : 'partial',
    finding: `Kept ${days(e.retentionDays)} (${setting}); the log currently covers ${days(e.log.spanDays)} (${e.log.total.toLocaleString('en-US')} calls).`,
    action: e.log.spanDays >= need ? undefined : `Coverage grows as the log ages; it reaches ${days(need)} on its own.`,
  };
}

function decisionLog(e: ComplianceEvidence): Assessment {
  if (!e.log.available) return { status: 'gap', finding: 'No decision log yet.', action: 'Run your agents through Mastyf (mastyf-ai connect, or Shield).' };
  const base = `${e.log.total.toLocaleString('en-US')} tool calls logged with server, tool, decision and rule (${e.log.blocked.toLocaleString('en-US')} blocked) since ${e.log.oldest?.slice(0, 10)}.`;
  const sg = e.receipts.signed;
  const sh = e.receipts.shield;
  if ((sg.present && !sg.valid) || (sh.present && !sh.valid)) {
    const what = sg.present && !sg.valid ? `signed receipts (${sg.error ?? 'verification failed'})` : `Shield ledger (${sh.error ?? 'verification failed'})`;
    return { status: 'gap', finding: `${base} The ${what} did not verify: records may have been altered or removed.`, action: 'Investigate before relying on these records; keep the files as they are for review.' };
  }
  const proofs: string[] = [];
  if (sg.present) proofs.push(`${sg.receipts.toLocaleString('en-US')} signed, hash-chained receipts from ${sg.source} verified (${sg.chains} chain${sg.chains === 1 ? '' : 's'})`);
  if (sh.present) proofs.push(`Shield's hash-chained ledger of ${sh.entries.toLocaleString('en-US')} receipts verified`);
  if (proofs.length) return { status: 'evidenced', finding: `${base} ${proofs.join('; ')}.` };
  return {
    status: 'partial',
    finding: `${base} No signed receipts yet, so the log alone does not prove it was not altered.`,
    action: e.scope.kind === 'machine' ? 'Update the Mastyf CLI: it now signs a receipt for every decision.' : 'Turn on Foresight-L (signed receipt per decision) or run Shield, whose ledger is hash-chained.',
  };
}

function preExecution(e: ComplianceEvidence): Assessment {
  if (e.policy.rules === 0 && !e.log.available) {
    return { status: 'gap', finding: 'No policy or checked calls found.', action: 'Protect your agents with mastyf-ai connect; the default policy blocks shell injection, secret leaks and risky paths.' };
  }
  return {
    status: e.log.available ? 'evidenced' : 'partial',
    finding:
      `Every tool call is checked before it runs${e.policy.rules ? ` against ${e.policy.rules} policy rules (${e.policy.blockingRules} blocking)` : ' against the built-in checks'}; ` +
      `${e.log.blocked.toLocaleString('en-US')} calls blocked so far. ${e.inventory.protected} of ${e.inventory.servers} configured MCP servers are behind Mastyf.`,
    action: e.inventory.protected < e.inventory.servers ? 'Protect the remaining servers (mastyf-ai connect, or Shield).' : undefined,
  };
}

function humanOversight(e: ComplianceEvidence): Assessment {
  if (e.humanReview.reviewRulesConfigured || e.humanReview.flagged > 0) {
    return {
      status: 'evidenced',
      finding: `${e.humanReview.flagged.toLocaleString('en-US')} calls held or flagged for review${e.humanReview.reviewRulesConfigured ? `; ${e.policy.reviewRules} rules route calls to a person` : ''}. Blocking rules stop actions outright.`,
    };
  }
  return {
    status: 'partial',
    finding: 'Calls can be blocked automatically, but no rule sends an action to a person before it runs.',
    action: 'Add review rules for high-impact actions (payments, deletes, access changes) so a person approves them.',
  };
}

function minimisation(e: ComplianceEvidence): Assessment {
  const enc = e.redaction.encryptedAtRest;
  return {
    status: enc ? 'evidenced' : 'partial',
    finding:
      'Secret-looking values and secret-named fields are redacted from logged arguments before storage and before any upload; old records are deleted after ' +
      `${days(e.retentionDays)}.` +
      (enc === true ? ' Logged arguments are encrypted at rest.' : enc === false ? ' Logged arguments are not encrypted at rest.' : ' Encryption at rest is the database provider\'s and is not confirmed here.'),
    action:
      enc === true ? undefined
      : enc === false ? 'Set MASTYF_AI_DB_ENCRYPT_AUDIT_ARGS=true with a field key to encrypt logged arguments.'
      : 'Confirm encryption at rest with your database provider (or ask Mastyf for the workspace database\'s).',
  };
}

function incidents(e: ComplianceEvidence, clock: string): Assessment {
  const n = e.recentBlocks.length;
  return {
    status: 'partial',
    finding:
      n > 0
        ? `${n === 1 ? '1 blocked action' : `${n} blocked actions`} in the last 30 days ${n === 1 ? 'is' : 'are'} listed below with timestamps, so ${n === 1 ? 'it' : 'each'} can be triaged against the ${clock} clock.`
        : 'No blocked actions in the last 30 days. Blocked attempts appear here with timestamps for triage.',
    action: 'Deciding whether an event is reportable, and reporting it, is your incident-response process; Mastyf supplies the record and the time it was noticed.',
  };
}

function inventory(e: ComplianceEvidence): Assessment {
  const where = e.scope.kind === 'machine' ? 'the agents on this machine' : `${e.scope.machines} connected machine${e.scope.machines === 1 ? '' : 's'}`;
  if (e.inventory.servers === 0) return { status: 'gap', finding: `No MCP servers found across ${where}.`, action: 'Run on the machines your agents use.' };
  return {
    status: 'evidenced',
    finding:
      e.scope.kind === 'machine'
        ? `${e.inventory.servers} MCP servers listed across ${where} (${e.inventory.published} published packages, scored in Mastyf Certified; see mastyf-ai check).`
        : `${e.inventory.servers} MCP servers used across ${where} in the log period, each named in the decision log.`,
  };
}

const org = (finding: string): Assessment => ({ status: 'organisational', finding });

function fallback(e: ComplianceEvidence): Assessment {
  const stop = e.policy.blockingRules > 0 || e.log.blocked > 0;
  return {
    status: stop ? 'partial' : 'gap',
    finding: stop
      ? `AI-driven actions can be stopped or held before they run (${e.policy.blockingRules} blocking and ${e.policy.reviewRules} review rules; ${e.log.blocked.toLocaleString('en-US')} calls stopped so far), and protection can be switched off per agent.`
      : 'No rule stops or holds an agent action yet.',
    action: 'Write and periodically test the fallback workflow for when an AI system is stopped (your process); Mastyf supplies the stop and the record.',
  };
}

function clockSync(e: ComplianceEvidence): Assessment {
  const c = e.clock;
  if (!c) {
    return {
      status: 'partial',
      finding: 'mastyf.ai timestamps come from its servers\' synchronised clocks; each of your machines keeps its own clock.',
      action: 'Run mastyf-ai compliance on each machine: it measures that machine against the NIC and NPL time servers.',
    };
  }
  const servers = c.configured.length ? `configured time servers: ${c.configured.join(', ')}` : 'no time server found in the usual config files';
  if (!c.checked) {
    return { status: 'partial', finding: `The NIC/NPL time servers could not be reached from here (${servers}).`, action: 'Run again with network access to UDP port 123, or check the offset by hand.' };
  }
  const off = Math.abs(c.offsetMs ?? 0);
  const measured = `Measured against ${c.answered.join(', ')}: this clock is ${off} ms ${c.offsetMs! >= 0 ? 'behind' : 'ahead'}`;
  if (off > 1000) return { status: 'gap', finding: `${measured}; ${servers}.`, action: 'Synchronise the clock to samay1.nic.in, samay2.nic.in or time.nplindia.org.' };
  if (!c.usesNicNpl) {
    return { status: 'partial', finding: `${measured}, within a second, but the ${servers} are not NIC or NPL.`, action: 'Point NTP at samay1.nic.in, samay2.nic.in or time.nplindia.org, as the Direction asks.' };
  }
  return { status: 'evidenced', finding: `${measured}; the host syncs with ${c.configured.filter((x) => ['samay1.nic.in', 'samay2.nic.in', 'time.nplindia.org'].includes(x)).join(', ')}.` };
}

function logsInIndia(e: ComplianceEvidence): Assessment {
  const r = retention(e, 180, 'Direction (iv)');
  const loc = e.location;
  const where = `Kept on ${loc.storedAt}; location: ${loc.basis}.`;
  if (loc.inIndia === false) return { status: 'gap', finding: `${r.finding} ${where} That is outside India.`, action: 'Keep these logs in India (an India region for the workspace database, or machines located in India).' };
  if (loc.inIndia === null) {
    return {
      status: r.status === 'gap' ? 'gap' : 'partial',
      finding: `${r.finding} ${where}`,
      action: [r.action, e.scope.kind === 'machine' ? 'If this machine is in India, confirm it: mastyf-ai compliance --data-location IN.' : 'Confirm the workspace database region is in India.'].filter(Boolean).join(' '),
    };
  }
  return { ...r, finding: `${r.finding} ${where}` };
}

/** SOC 2 CC6.7: what leaves through agent tool calls is checked, and secrets are kept out of the records. */
function transmission(e: ComplianceEvidence): Assessment {
  if (!e.log.available) return { status: 'gap', finding: 'No checked tool calls yet.', action: 'Run your agents through Mastyf (mastyf-ai connect, or Shield).' };
  const rules = e.policy.blockingRules;
  return {
    status: rules > 0 ? 'evidenced' : 'partial',
    finding:
      `Every outgoing tool call is checked before it runs (${e.log.blocked.toLocaleString('en-US')} blocked so far)` +
      `${rules ? `, against ${rules} blocking rules` : ' against the built-in checks only'}; secret-looking values are redacted from the records.`,
    action: rules ? undefined : 'Add blocking rules for where data may go (allowed hosts, recipients, paths) so the restriction is your own, written down.',
  };
}

export const FRAMEWORKS: Framework[] = [
  {
    id: 'eu-ai-act',
    name: 'EU AI Act',
    instrument: 'Regulation (EU) 2024/1689',
    scope: 'Mainly high-risk AI systems, and their providers and deployers; some duties apply more widely.',
    provisions: [
      { id: 'art9', citation: 'Art. 9', title: 'Risk management system', obligation: 'Identify, evaluate and mitigate risks of the AI system throughout its lifecycle.', assess: preExecution },
      { id: 'art12', citation: 'Art. 12', title: 'Record-keeping', obligation: 'Automatically record events (logs) over the lifetime of the system, for traceability.', assess: decisionLog },
      { id: 'art14', citation: 'Art. 14', title: 'Human oversight', obligation: 'Allow people to oversee the system, and to intervene or stop it.', assess: humanOversight },
      { id: 'art15', citation: 'Art. 15', title: 'Accuracy, robustness and cybersecurity', obligation: 'Be resilient to attempts to alter use or behaviour, including manipulation of inputs.', assess: preExecution },
      { id: 'art26-6', citation: 'Art. 26(6)', title: 'Deployers keep logs', obligation: 'Deployers keep the automatically generated logs under their control for at least six months.', assess: (e) => retention(e, 183, 'Art. 26(6)') },
      { id: 'art73', citation: 'Art. 73', title: 'Reporting serious incidents', obligation: 'Report serious incidents to the market surveillance authority, in general within 15 days of becoming aware (shorter for some).', assess: (e) => incidents(e, 'Art. 73') },
      { id: 'art4', citation: 'Art. 4', title: 'AI literacy', obligation: 'Ensure staff dealing with AI systems have sufficient AI literacy.', assess: () => org('Training and awareness are organisational duties; Mastyf does not evidence them.') },
    ],
  },
  {
    id: 'dpdp',
    name: 'India DPDP Act',
    instrument: 'Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025',
    scope: 'Data Fiduciaries processing digital personal data in India.',
    provisions: [
      { id: 's8-5', citation: 'Sec. 8(5)', title: 'Reasonable security safeguards', obligation: 'Protect personal data with reasonable security safeguards to prevent a personal data breach.', assess: preExecution },
      { id: 'r6-logs', citation: 'Rule 6', title: 'Logs and monitoring', obligation: 'Safeguards include access control, monitoring and logs to detect unauthorised access; logs are kept for one year.', assess: (e) => retention(e, 365, 'Rule 6') },
      { id: 's8-6', citation: 'Sec. 8(6), Rule 7', title: 'Breach intimation', obligation: 'Intimate a personal data breach to the Data Protection Board and each affected Data Principal; a detailed report to the Board within 72 hours.', assess: (e) => incidents(e, '72-hour') },
      { id: 'min', citation: 'Sec. 8(7)', title: 'Erasure when no longer needed', obligation: 'Erase personal data once the purpose is served, unless retention is required by law.', assess: minimisation },
      { id: 's6', citation: 'Sec. 6', title: 'Consent', obligation: 'Process personal data on free, specific, informed consent (or a legitimate use).', assess: () => org('Consent and notice are organisational duties; Mastyf does not evidence them.') },
    ],
  },
  {
    id: 'rbi-free-ai',
    name: 'RBI FREE-AI',
    instrument:
      'Report of the RBI Committee on a Framework for Responsible and Ethical Enablement of AI (FREE-AI), 13 August 2025; recommendation numbers as in its Summary of Sutras and Recommendations',
    scope: 'Regulated entities of the Reserve Bank of India using AI.',
    provisions: [
      { id: 'rec14', citation: 'Rec. 14', title: 'Board Approved AI Policy', obligation: 'Adopt a board-approved AI policy covering governance, accountability, risk appetite, safeguards and auditability.', assess: () => org('Board policy is an organisational duty; Mastyf does not evidence it.') },
      { id: 'rec16', citation: 'Rec. 16', title: 'AI System Governance Framework', obligation: 'Govern AI systems with human oversight (especially for medium and high-risk uses) and ongoing monitoring.', assess: humanOversight },
      { id: 'rec19', citation: 'Rec. 19', title: 'Cybersecurity Measures', obligation: 'Identify the security risks that come with using AI and protect against them.', assess: preExecution },
      { id: 'rec20', citation: 'Rec. 20', title: 'Red Teaming', obligation: 'Run structured red teaming across the AI lifecycle, proportionate to risk.', assess: () => org("Red teaming is your process. Mastyf's Threat Lab and Security Swarm can run attack tests against your agents; their results are not counted here.") },
      { id: 'rec21', citation: 'Rec. 21', title: 'Business Continuity Plan for AI Systems', obligation: 'Have fallback mechanisms for AI systems and test the fallback workflows periodically.', assess: fallback },
      { id: 'rec22', citation: 'Rec. 22', title: 'AI Incident Reporting and Sectoral Risk Intelligence Framework', obligation: 'Detect, record and report AI incidents under the regulators\' incident reporting framework.', assess: (e) => incidents(e, 'reporting') },
      { id: 'rec23', citation: 'Rec. 23', title: 'AI Inventory within REs and Sector-Wide Repository', obligation: 'Keep a comprehensive internal AI inventory of models, use cases and dependencies, updated at least half-yearly.', assess: inventory },
      { id: 'rec24', citation: 'Rec. 24', title: 'AI Audit Framework', obligation: 'Run a risk-based AI audit framework, with records that support internal and third-party audits.', assess: decisionLog },
      { id: 'rec25', citation: 'Rec. 25', title: 'Disclosures by REs', obligation: 'Include AI-related disclosures in annual reports and on websites.', assess: () => org('Disclosures are an organisational duty; Mastyf does not evidence them.') },
    ],
  },
  {
    id: 'cert-in',
    name: 'CERT-In Directions',
    instrument: 'CERT-In Directions No. 20(3)/2022-CERT-In of 28 April 2022, under Sec. 70B(6) of the IT Act, 2000',
    scope: 'Service providers, intermediaries, data centres, body corporates and government organisations in India.',
    provisions: [
      { id: 'logs', citation: 'Direction (iv)', title: 'Logs for 180 days, in India', obligation: 'Maintain logs of all ICT systems for a rolling 180 days, within Indian jurisdiction.', assess: logsInIndia },
      { id: 'report', citation: 'Direction (ii)', title: 'Report incidents within 6 hours', obligation: 'Report listed cyber incidents to CERT-In within 6 hours of noticing them.', assess: (e) => incidents(e, '6-hour') },
      { id: 'clock', citation: 'Direction (i)', title: 'Clock synchronisation', obligation: 'Synchronise ICT system clocks to the NTP servers of NIC or NPL.', assess: clockSync },
    ],
  },
  {
    id: 'soc2',
    name: 'SOC 2',
    instrument:
      'AICPA 2017 Trust Services Criteria for Security, Availability, Processing Integrity, Confidentiality, and Privacy (Revised Points of Focus, 2022)',
    scope:
      'Service organisations whose customers ask for a SOC 2 report. The report itself is an attestation by a licensed CPA firm; this maps the criteria that AI agents acting through tools touch to the evidence Mastyf holds for it.',
    provisions: [
      { id: 'cc6-1', citation: 'CC6.1', title: 'Logical access security', obligation: 'Restrict logical access to information assets to authorised users, processes and actions.', assess: preExecution },
      { id: 'cc6-6', citation: 'CC6.6', title: 'Threats from outside the system boundary', obligation: 'Protect against threats from sources outside the system, such as manipulated inputs reaching an agent.', assess: preExecution },
      { id: 'cc6-7', citation: 'CC6.7', title: 'Restricting transmission of information', obligation: 'Restrict the transmission, movement and removal of information to authorised parties and processes.', assess: transmission },
      { id: 'cc6-8', citation: 'CC6.8', title: 'Unauthorised or malicious software', obligation: 'Prevent or detect the introduction of unauthorised or malicious software.', assess: inventory },
      { id: 'cc7-2', citation: 'CC7.2', title: 'Monitoring for anomalies', obligation: 'Monitor system components for anomalies that indicate malicious acts or errors, and analyse them.', assess: decisionLog },
      { id: 'cc7-3', citation: 'CC7.3', title: 'Evaluating security events', obligation: 'Evaluate security events to decide whether they are incidents, and act on them.', assess: (e) => incidents(e, 'incident-response') },
      { id: 'cc7-4', citation: 'CC7.4', title: 'Responding to incidents', obligation: 'Respond to identified incidents with a defined programme to contain and remediate them.', assess: fallback },
      { id: 'cc4-1', citation: 'CC4.1', title: 'Controls operating over the period', obligation: 'Evaluate whether controls are present and functioning; a Type II report tests them across an observation period, commonly 6 to 12 months.', assess: (e) => retention(e, 365, 'a 12-month Type II period') },
      { id: 'cc9-2', citation: 'CC9.2', title: 'Vendor and business partner risk', obligation: 'Assess and manage risks from vendors and business partners, including third-party tools agents connect to.', assess: inventory },
      { id: 'c1-2', citation: 'C1.2', title: 'Disposal of confidential information', obligation: 'Dispose of confidential information when it is no longer needed.', assess: minimisation },
      { id: 'cc8-1', citation: 'CC8.1', title: 'Change management', obligation: 'Authorise, test, approve and document changes to infrastructure, software and procedures.', assess: () => org('Change management is your process. Policy changes in Mastyf are versioned, but approving and testing them is not evidenced here.') },
      { id: 'cc1', citation: 'CC1–CC3, CC5', title: 'Control environment, communication, risk assessment', obligation: 'Integrity and ethics, board oversight, roles, risk assessment and control activities across the organisation.', assess: () => org('Organisation-wide criteria are your process and your auditor\'s to test; Mastyf does not evidence them.') },
    ],
  },
];

export function frameworksFor(ids: FrameworkId[] | 'all'): Framework[] {
  return ids === 'all' ? FRAMEWORKS : FRAMEWORKS.filter((f) => ids.includes(f.id));
}

export interface FrameworkResult {
  framework: Framework;
  results: Array<{ provision: Provision; assessment: Assessment }>;
  counts: Record<Status, number>;
}

export function assess(e: ComplianceEvidence, frameworks: Framework[]): FrameworkResult[] {
  return frameworks.map((framework) => {
    const results = framework.provisions.map((provision) => ({ provision, assessment: provision.assess(e) }));
    const counts: Record<Status, number> = { evidenced: 0, partial: 0, gap: 0, organisational: 0 };
    for (const r of results) counts[r.assessment.status]++;
    return { framework, results, counts };
  });
}
