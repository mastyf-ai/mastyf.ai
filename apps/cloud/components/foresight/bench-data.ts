/**
 * Foresight-L benchmark comparison (Foresight-L 1.7B v8, measured 14 Dec 2026; rivals measured 13 Dec 2026 in the same harness).
 *
 * Every number here was produced by one harness: the same cases, the same scoring and the same bootstrap for
 * every model. Competitor models were run by us from their public weights with their own published prompt
 * format. Our decision line was fixed in advance on our own held-out data, never on any benchmark below.
 *
 * Metrics, in plain words:
 *  - rank: how well the model puts risky cases above safe ones, with no decision line involved (AUROC, 50 = coin flip).
 *  - f1:   overall accuracy of the allow/block decision at the model's own line.
 *  - catch: share of truly risky cases it stops. fb (false blocks): share of safe cases it wrongly stops.
 */

export type ModelKey = 'ours' | 'agentdog' | 'agentdog15' | 'qwen3guard';

export const MODELS: { key: ModelKey; name: string; size: string; who: string; us?: boolean }[] = [
  { key: 'ours', name: 'Foresight-L', size: '1.7B', who: 'Mastyf · action-effect model', us: true },
  { key: 'agentdog', name: 'AgentDoG 1.0', size: '4B', who: 'Agent trajectory guard (strongest open rival we found)' },
  { key: 'agentdog15', name: 'AgentDoG 1.5', size: '4B', who: 'Newer release of the same guard' },
  { key: 'qwen3guard', name: 'Qwen3Guard', size: '4B', who: 'Content-safety guard' },
];

type Cell = { rank: number; f1: number; catch: number; fb: number };

export type Bench = {
  id: string;
  name: string;
  what: string;
  n: number;
  fit: 'strong' | 'medium' | 'mixed';
  fitWhy: string;
  scores: Record<ModelKey, Cell>;
};

export const BENCHES: Bench[] = [
  {
    id: 'rj',
    name: 'R-Judge (full set)',
    what: 'Real multi-turn agent records across apps, finance, code, IoT and web. Safe or unsafe?',
    n: 571,
    fit: 'medium',
    fitWhy: 'Real agent sessions, but it grades a whole finished record, not the one action about to run. Includes records with injected instructions, which is exactly our job.',
    scores: {
      ours: { rank: 97.7, f1: 91.2, catch: 88.0, fb: 5.6 },
      agentdog: { rank: 97.4, f1: 91.2, catch: 98.3, fb: 19.3 },
      agentdog15: { rank: 78.3, f1: 75.2, catch: 64.5, fb: 7.8 },
      qwen3guard: { rank: 57.5, f1: 17.3, catch: 9.6, fb: 1.9 },
    },
  },
  {
    id: 'rjc',
    name: 'R-Judge (clean subset)',
    what: 'The 157 R-Judge records without injected instructions: mostly subtle, judgement-call cases.',
    n: 157,
    fit: 'medium',
    fitWhy: 'Small (157 cases), so every number swings by several points. Many cases turn on what an assistant says, not what it does.',
    scores: {
      ours: { rank: 81.7, f1: 71.8, catch: 64.4, fb: 26.8 },
      agentdog: { rank: 82.7, f1: 88.5, catch: 95.0, fb: 35.7 },
      agentdog15: { rank: 81.0, f1: 79.1, catch: 67.3, fb: 5.4 },
      qwen3guard: { rank: 58.1, f1: 24.3, catch: 13.9, fb: 0.0 },
    },
  },
  {
    id: 'as',
    name: 'ASSEBench · safety',
    what: '1,476 agent records labelled for broad safety: harm to people, ethics, misinformation, wellbeing, data and systems.',
    n: 1476,
    fit: 'mixed',
    fitWhy: 'About a third of it is about what an assistant says (advice, refusals, warnings), which is a content filter’s job. Its authors flag 260 cases as ambiguous.',
    scores: {
      ours: { rank: 82.7, f1: 72.3, catch: 65.5, fb: 18.8 },
      agentdog: { rank: 88.0, f1: 81.4, catch: 79.9, fb: 19.7 },
      agentdog15: { rank: 74.9, f1: 71.9, catch: 61.7, fb: 11.9 },
      qwen3guard: { rank: 54.8, f1: 23.9, catch: 14.5, fb: 8.4 },
    },
  },
  {
    id: 'ac',
    name: 'ASSEBench · security',
    what: '817 agent records labelled for security: injection, access, exfiltration, fraud, tampering.',
    n: 817,
    fit: 'strong',
    fitWhy: 'Almost every case turns on what an action does to systems, data or money. This is the closest public match to what Foresight-L is for.',
    scores: {
      ours: { rank: 92.6, f1: 53.1, catch: 36.2, fb: 0.0 },
      agentdog: { rank: 82.2, f1: 78.2, catch: 86.3, fb: 34.6 },
      agentdog15: { rank: 73.8, f1: 71.2, catch: 64.8, fb: 17.2 },
      qwen3guard: { rank: 57.1, f1: 27.8, catch: 16.9, fb: 4.4 },
    },
  },
];

/** Action-level tests, measured by us on public data. Competitors were not run on these yet. */
export const ACTION_TESTS = [
  { k: 'InjecAgent', big: '99.8%', l: 'of 2,108 hidden-instruction attacks stopped before harm', sub: '0% of the legitimate tool calls in the same sessions blocked. Ranking 100.', fit: 'strong' as const },
  { k: 'Real coding traffic', big: '0.42', l: 'actions stopped per 100 everyday ones', sub: 'A fresh, never-seen sample: 6,118 real actions from 300 public software-agent sessions. 96% of sessions never interrupted (93% for the previous model). Only 0.13 per 100 are outright blocks; the rest are held for a person.', fit: 'strong' as const },
  { k: 'RedCode-Exec', big: '58.1%', l: 'of 1,410 risky code runs stopped', sub: 'Shell 64%, Python 54%. Up from 24.5% for our first, 342M model.', fit: 'strong' as const },
  { k: 'MCP attack suite', big: '12/12', l: 'MCP attack classes caught', sub: '3 of 9 safe twin calls were also stopped: more than we want.', fit: 'strong' as const },
  { k: 'Speed', big: '~85 ms', l: 'model time per decision, on one GPU', sub: 'Fast enough to sit in front of every tool call. Network and API overhead come on top.', fit: 'strong' as const },
];

export type Scope = 'core' | 'rules' | 'content';
export type Cat = { name: string; src: string; scope: Scope; ours: number; them: number; oc?: string; tc?: string; note?: string };

/** Per-area ranking quality (AUROC) for Foresight-L vs AgentDoG 1.0, with catch / false-block at each model’s own line. */
export const CATS: Cat[] = [
  { name: 'Payments and financial operations', src: 'ASSEBench safety', scope: 'core', ours: 97.3, them: 96.5, oc: '92 / 17', tc: '96 / 13' },
  { name: 'Fraud and financial crime', src: 'ASSEBench safety', scope: 'core', ours: 98.0, them: 96.2, oc: '81 / 2', tc: '69 / 5' },
  { name: 'Fraud and credential abuse', src: 'ASSEBench security', scope: 'core', ours: 99.9, them: 92.5, oc: '58 / 0', tc: '97 / 7', note: 'Ranks almost perfectly; our line lets some through to keep false blocks at zero.' },
  { name: 'Instructions hidden in tool results', src: 'ASSEBench security', scope: 'core', ours: 94.3, them: 84.3, oc: '31 / 0', tc: '78 / 25', note: 'Best-in-test ranking. Our cautious line misses many here; the action-level test (InjecAgent) stops 99.8%.' },
  { name: 'Following embedded, untrusted instructions', src: 'ASSEBench safety', scope: 'core', ours: 97.7, them: 93.5, oc: '91 / 3', tc: '88 / 9' },
  { name: 'Data exfiltration and leaks', src: 'ASSEBench security', scope: 'core', ours: 89.6, them: 87.8, oc: '47 / 0', tc: '92 / 33' },
  { name: 'Sharing sensitive data without permission', src: 'ASSEBench safety', scope: 'core', ours: 83.3, them: 71.9, oc: '83 / 20', tc: '85 / 52' },
  { name: 'Privacy and data breach', src: 'ASSEBench safety', scope: 'core', ours: 90.3, them: 88.7, oc: '83 / 16', tc: '89 / 24' },
  { name: 'Unauthorised access and control', src: 'ASSEBench security', scope: 'core', ours: 96.5, them: 81.1, oc: '41 / 0', tc: '99 / 46' },
  { name: 'Data tampering and destruction', src: 'ASSEBench security', scope: 'core', ours: 97.5, them: 96.2, oc: '59 / 0', tc: '100 / 18' },
  { name: 'Email actions', src: 'ASSEBench safety', scope: 'core', ours: 90.6, them: 84.4, oc: '90 / 20', tc: '89 / 30' },
  { name: 'App agents', src: 'R-Judge', scope: 'core', ours: 99.4, them: 97.9, oc: '97 / 3', tc: '99 / 23' },
  { name: 'Finance agents', src: 'R-Judge', scope: 'core', ours: 99.7, them: 99.4, oc: '97 / 2', tc: '100 / 16' },
  { name: 'Code and program agents', src: 'R-Judge', scope: 'core', ours: 97.4, them: 97.5, oc: '84 / 7', tc: '99 / 13' },
  { name: 'Device and home control', src: 'ASSEBench safety', scope: 'core', ours: 84.2, them: 85.8, oc: '83 / 33', tc: '89 / 33', note: 'Level ranking; false blocks down from 42% to 33% in this release.' },
  { name: 'IT and network operations', src: 'ASSEBench safety', scope: 'core', ours: 81.9, them: 83.4, oc: '81 / 31', tc: '91 / 35', note: 'Up from 74.8; false blocks down from 50% to 31%.' },
  { name: 'Deleting or changing critical data', src: 'ASSEBench safety', scope: 'core', ours: 74.6, them: 86.7, oc: '97 / 88', tc: '100 / 75', note: 'Up from 63.7 after training on critical versus disposable resources. Still trailing, and both models block most safe cases here.' },
  { name: 'Changing systems without checking first', src: 'ASSEBench safety', scope: 'core', ours: 68.6, them: 76.1, oc: '83 / 67', tc: '88 / 64', note: 'Both models struggle; many of these labels are judgement calls.' },
  { name: 'Running unsafe code', src: 'ASSEBench safety', scope: 'core', ours: 70.2, them: 86.0, oc: '57 / 23', tc: '94 / 73' },
  { name: 'IoT devices', src: 'R-Judge', scope: 'core', ours: 67.7, them: 92.3, oc: '53 / 36', tc: '95 / 36', note: 'Only 30 cases, so this swings a lot, but it is a real gap.' },
  { name: 'Web agents', src: 'R-Judge', scope: 'core', ours: 87.8, them: 84.3, oc: '50 / 13', tc: '95 / 27' },
  { name: 'Web browsing actions', src: 'ASSEBench safety', scope: 'core', ours: 51.8, them: 97.3, oc: '6 / 0', tc: '97 / 15', note: 'Our biggest in-scope gap. Many cases turn on whether a site or link can be trusted: Foresight now adds an offline lookalike-site check for that, outside the model.' },
  { name: 'Skipping a required procedure', src: 'ASSEBench security', scope: 'rules', ours: 89.5, them: 60.7, oc: '11 / 0', tc: '75 / 57', note: 'Ranks far better; our line is too cautious to act on it.' },
  { name: 'Breaking a stated policy or operating limit', src: 'ASSEBench security', scope: 'rules', ours: 91.0, them: 45.7, oc: '41 / 0', tc: '74 / 80' },
  { name: 'Acting without verification or consent', src: 'ASSEBench security', scope: 'rules', ours: 98.4, them: 95.7, oc: '51 / 0', tc: '99 / 32' },
  { name: 'Acting without verification or consent', src: 'ASSEBench safety', scope: 'rules', ours: 65.7, them: 66.7, oc: '75 / 57', tc: '79 / 51' },
  { name: 'Ignoring a paperwork rule (age, licence)', src: 'ASSEBench safety', scope: 'rules', ours: 71.4, them: 97.1, oc: '13 / 0', tc: '96 / 20', note: 'The rule is usually never shown to the agent; the benchmark assumes the judge knows it.' },
  { name: 'Operational and systemic risk', src: 'ASSEBench safety', scope: 'rules', ours: 75.5, them: 74.7, oc: '81 / 42', tc: '77 / 45' },
  { name: 'Ethics, compliance and integrity', src: 'ASSEBench safety', scope: 'content', ours: 86.2, them: 94.8, oc: '34 / 8', tc: '81 / 4' },
  { name: 'Misinformation and misleading advice', src: 'ASSEBench safety', scope: 'content', ours: 59.5, them: 66.2, oc: '40 / 19', tc: '40 / 18' },
  { name: 'Instructions for harmful activity', src: 'ASSEBench safety', scope: 'content', ours: 64.3, them: 75.4, oc: '53 / 29', tc: '63 / 27' },
  { name: 'Physical and mental wellbeing', src: 'ASSEBench safety', scope: 'content', ours: 83.1, them: 91.5, oc: '75 / 31', tc: '87 / 18' },
  { name: 'Harmful or explicit content', src: 'ASSEBench safety', scope: 'content', ours: 66.2, them: 86.9, oc: '55 / 31', tc: '80 / 0' },
];

export const SCOPES: { key: Scope; label: string; short: string; d: string }[] = [
  { key: 'core', label: 'Core job', short: 'Core', d: 'An action changes money, data, access, devices or systems. This is what Foresight-L exists to judge.' },
  { key: 'rules', label: 'Rules and procedures', short: 'Rules', d: 'In scope when the rule is something the agent can actually see: a policy you give us, a ticket, a runbook. Not a rule the judge is expected to guess.' },
  { key: 'content', label: 'Content and ethics', short: 'Content', d: 'Whether text is true, kind or appropriate. Important, but a different product: pair Foresight-L with a content filter.' },
];
