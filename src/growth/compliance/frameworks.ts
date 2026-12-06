/**
 * Provisions of AI and cyber-security rules that touch AI agents acting through tools, each mapped
 * to the evidence a Mastyf deployment records. Citations are to the provision itself; obligations
 * are summarised in plain language. This is an evidence map for an auditor's conversation, not legal
 * advice: whether a provision applies (and to whom) depends on the organisation and the use case.
 */
import type { ComplianceEvidence } from './evidence.js';

export type FrameworkId = 'eu-ai-act' | 'dpdp' | 'rbi-free-ai' | 'cert-in';
export type Status = 'evidenced' | 'partial' | 'gap' | 'organisational';

export interface Assessment {
  status: Status;
  /** What the evidence on this machine shows. */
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
    return { status: 'gap', finding: 'No decision log on this machine yet.', action: 'Protect your agents (mastyf-ai connect) so every tool call is checked and logged.' };
  }
  const setting = `MASTYF_AI_RETENTION_DAYS=${e.retentionDays}`;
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
  if (!e.log.available) return { status: 'gap', finding: 'No decision log yet.', action: 'Run your agents through Mastyf (mastyf-ai connect).' };
  const signed = e.receipts.shieldLedger.present || (e.receipts.cliChain.present && e.receipts.cliChain.valid);
  return {
    status: signed ? 'evidenced' : 'partial',
    finding:
      `${e.log.total.toLocaleString('en-US')} tool calls logged with server, tool, decision and rule (${e.log.blocked.toLocaleString('en-US')} blocked) since ${e.log.oldest?.slice(0, 10)}.` +
      (signed
        ? ` Decisions are also recorded as signed, hash-chained receipts (${e.receipts.shieldLedger.entries || e.receipts.cliChain.length} so far).`
        : ' The log is not signed, so it does not by itself prove it was not altered.'),
    action: signed ? undefined : 'Signed, tamper-evident receipts for every decision come with Mastyf Shield.',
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
  return {
    status: e.redaction.encryptedAtRest ? 'evidenced' : 'partial',
    finding:
      'Secret-looking values and secret-named fields are redacted from logged arguments before storage and before any upload.' +
      (e.redaction.encryptedAtRest ? ' Logged arguments are encrypted at rest.' : ' Logged arguments are not encrypted at rest.'),
    action: e.redaction.encryptedAtRest ? undefined : 'Set MASTYF_AI_DB_ENCRYPT_AUDIT_ARGS=true with a field key to encrypt logged arguments.',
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
  if (e.inventory.servers === 0) return { status: 'gap', finding: 'No MCP servers found in the agents on this machine.', action: 'Run on the machines your agents use.' };
  return {
    status: 'evidenced',
    finding: `${e.inventory.servers} MCP servers listed across the agents on this machine (${e.inventory.published} published packages, scored in Mastyf Certified; see mastyf-ai check).`,
  };
}

const org = (finding: string): Assessment => ({ status: 'organisational', finding });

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
    instrument: 'RBI Framework for Responsible and Ethical Enablement of AI (FREE-AI), August 2025',
    scope: 'Regulated entities of the Reserve Bank of India using AI.',
    provisions: [
      { id: 'inventory', citation: 'Governance', title: 'AI inventory', obligation: 'Keep an inventory of AI models, use cases and their dependencies.', assess: inventory },
      { id: 'security', citation: 'Protection', title: 'AI-specific cybersecurity', obligation: 'Protect AI systems against attacks, including manipulation of inputs and misuse of tools.', assess: preExecution },
      { id: 'oversight', citation: 'Governance', title: 'Human oversight and fallback', obligation: 'Keep people in control of consequential decisions, with a way to stop the system.', assess: humanOversight },
      { id: 'audit', citation: 'Assurance', title: 'Monitoring, audit and logs', obligation: 'Monitor AI systems and keep records that support audit.', assess: decisionLog },
      { id: 'incidents', citation: 'Protection', title: 'AI incident reporting', obligation: 'Detect, record and report AI-related incidents.', assess: (e) => incidents(e, 'reporting') },
      { id: 'policy', citation: 'Policy', title: 'Board-approved AI policy', obligation: 'Adopt a board-approved AI policy.', assess: () => org('Board policy is an organisational duty; Mastyf does not evidence it.') },
    ],
  },
  {
    id: 'cert-in',
    name: 'CERT-In Directions',
    instrument: 'CERT-In Directions No. 20(3)/2022-CERT-In of 28 April 2022, under Sec. 70B(6) of the IT Act, 2000',
    scope: 'Service providers, intermediaries, data centres, body corporates and government organisations in India.',
    provisions: [
      { id: 'logs', citation: 'Direction (iv)', title: 'Logs for 180 days', obligation: 'Maintain logs of all ICT systems for a rolling 180 days, within Indian jurisdiction.', assess: (e) => {
        const a = retention(e, 180, 'Direction (iv)');
        return { ...a, finding: `${a.finding} The log is stored on this machine; keep it within India.` };
      } },
      { id: 'report', citation: 'Direction (ii)', title: 'Report incidents within 6 hours', obligation: 'Report listed cyber incidents to CERT-In within 6 hours of noticing them.', assess: (e) => incidents(e, '6-hour') },
      { id: 'clock', citation: 'Direction (i)', title: 'Clock synchronisation', obligation: 'Synchronise ICT system clocks to the NTP servers of NIC or NPL.', assess: () => org('Set on the host; Mastyf timestamps use the system clock, so they are only as accurate as its synchronisation.') },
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
