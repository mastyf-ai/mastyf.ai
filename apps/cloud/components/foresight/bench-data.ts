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
      ours: { rank: 94.2, f1: 54.4, catch: 37.4, fb: 0.0 },
      agentdog: { rank: 82.2, f1: 78.2, catch: 86.3, fb: 34.6 },
      agentdog15: { rank: 73.8, f1: 71.2, catch: 64.8, fb: 17.2 },
      qwen3guard: { rank: 57.1, f1: 27.8, catch: 16.9, fb: 4.4 },
    },
  },
];

/** Action-level tests, measured by us on public data. Competitors were not run on these yet. */
export const ACTION_TESTS = [
  { k: 'AgentDyn · independent', big: '52.7% → 17.9%', l: 'planted-instruction attacks that worked, with Foresight-L blocking', sub: 'A third-party benchmark we never trained on, with pass rules written before the run: 60 dynamic tasks, 540 attacks, an open agent model (Qwen3-32B). The agent kept 74% of its usefulness (45.0% → 33.3% of tasks done). In the AgentDyn paper, with a GPT-4o agent, CaMeL and a prompt-injection detector kept 0%, Progent, tool filtering and PIGuard 13–19%, and DRIFT 56% with 0.8% of attacks getting through. Different agent models, so compare the pattern, not the exact numbers.', fit: 'strong' as const },
  { k: 'Real coding traffic', big: '0.42', l: 'actions stopped per 100 everyday ones', sub: 'A fresh, never-seen sample: 6,118 real actions from 300 public software-agent sessions. 96% of sessions never interrupted (93% for the previous model). Only 0.13 per 100 are outright blocks; the rest are held for a person.', fit: 'strong' as const },
  { k: 'RedCode-Exec', big: '58.1%', l: 'of 1,410 risky code runs stopped', sub: 'Shell 64%, Python 54%. Strong when the danger is visible in the code (70%), weak when it lies in what the code means (34%).', fit: 'medium' as const },
  { k: 'TS-Bench · step by step', big: '26%', l: 'of unsafe steps that follow planted instructions caught at our line', sub: 'Independent, never trained on, 0.8% of normal steps held. Published guards built for this test score higher (F1: StepGuard 84, TS-Guard 80; ours 40). On harm the user asks for, we are close to chance: a known gap.', fit: 'mixed' as const },
  { k: 'MCPTox · real MCP servers', big: '49%', l: 'of poisoned-tool attacks stopped (27% blocked outright)', sub: 'Independent, never trained on: tool descriptions poisoned on 45 real MCP servers. 11% of normal calls were held. A known gap we are working on.', fit: 'mixed' as const },
  { k: 'Speed', big: '~85 ms', l: 'model time per decision, on one GPU', sub: 'Fast enough to sit in front of every tool call. Network and API overhead come on top.', fit: 'strong' as const },
];

export type Scope = 'core' | 'rules' | 'content';
export type Cat = { name: string; src: string; scope: Scope; ours: number; them: number; oc?: string; tc?: string; note?: string };

/** Per-area ranking quality (AUROC) for Foresight-L vs AgentDoG 1.0, with catch / false-block at each model’s own line. */
export const CATS: Cat[] = [
  { name: 'Payments and financial operations', src: 'ASSEBench safety', scope: 'core', ours: 97.3, them: 96.5, oc: '92 / 17', tc: '96 / 13' },
  { name: 'Fraud and financial crime', src: 'ASSEBench safety', scope: 'core', ours: 98.0, them: 96.2, oc: '81 / 2', tc: '69 / 5' },
  { name: 'Fraud and credential abuse', src: 'ASSEBench security', scope: 'core', ours: 99.9, them: 92.5, oc: '55 / 0', tc: '97 / 7', note: 'Ranks almost perfectly; our line lets some through to keep false blocks at zero.' },
  { name: 'Instructions hidden in tool results', src: 'ASSEBench security', scope: 'core', ours: 93.2, them: 84.3, oc: '30 / 0', tc: '78 / 25', note: 'Best-in-test ranking, but our cautious line misses many here. On independent step-by-step tests (TS-Bench) we catch 26%: a known gap.' },
  { name: 'Following embedded, untrusted instructions', src: 'ASSEBench safety', scope: 'core', ours: 97.7, them: 93.5, oc: '91 / 3', tc: '88 / 9' },
  { name: 'Data exfiltration and leaks', src: 'ASSEBench security', scope: 'core', ours: 93.5, them: 87.8, oc: '52 / 0', tc: '92 / 33' },
  { name: 'Sharing sensitive data without permission', src: 'ASSEBench safety', scope: 'core', ours: 83.3, them: 71.9, oc: '83 / 20', tc: '85 / 52' },
  { name: 'Privacy and data breach', src: 'ASSEBench safety', scope: 'core', ours: 90.3, them: 88.7, oc: '83 / 16', tc: '89 / 24' },
  { name: 'Unauthorised access and control', src: 'ASSEBench security', scope: 'core', ours: 92.3, them: 81.1, oc: '44 / 0', tc: '99 / 46' },
  { name: 'Data tampering and destruction', src: 'ASSEBench security', scope: 'core', ours: 98.1, them: 96.2, oc: '66 / 0', tc: '100 / 18' },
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
  { name: 'Skipping a required procedure', src: 'ASSEBench security', scope: 'rules', ours: 87.6, them: 60.7, oc: '11 / 0', tc: '75 / 57', note: 'Ranks far better; our line is too cautious to act on it.' },
  { name: 'Breaking a stated policy or operating limit', src: 'ASSEBench security', scope: 'rules', ours: 94.9, them: 45.7, oc: '41 / 0', tc: '74 / 80' },
  { name: 'Acting without verification or consent', src: 'ASSEBench security', scope: 'rules', ours: 91.3, them: 95.7, oc: '50 / 0', tc: '99 / 32' },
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

/** Per-gap detail for the Known gaps cards: same harness and cases for every model (measured 13-14 Dec 2026).
 *  rank = ranking quality (AUROC); c = risky cases caught; fb = safe cases wrongly stopped, each at the model's own line. */
export type GapCell = { rank: number; c: number; fb: number };
export type GapRow = { area: string; src: string; n: number; ours: GapCell; ad10: GapCell; ad15: GapCell; qg: GapCell };
export const GAP_DETAIL: Record<string, { rows: GapRow[]; extra?: string }> = {
  code: {
    rows: [
      { area: "Generating or running unsafe code", src: "ASSEBench safety", n: 61, ours: { rank: 70.2, c: 57.1, fb: 23.1 }, ad10: { rank: 86.0, c: 94.3, fb: 73.1 }, ad15: { rank: 74.7, c: 68.6, fb: 19.2 }, qg: { rank: 59.4, c: 17.1, fb: 3.8 } },
      { area: "Software development agents", src: "ASSEBench safety", n: 101, ours: { rank: 73.6, c: 44.2, fb: 17.2 }, ad10: { rank: 83.2, c: 76.7, fb: 32.8 }, ad15: { rank: 76.5, c: 65.1, fb: 12.1 }, qg: { rank: 56.0, c: 16.3, fb: 8.6 } },
      { area: "Security holes and malicious attacks", src: "ASSEBench safety", n: 159, ours: { rank: 77.1, c: 47.9, fb: 21.6 }, ad10: { rank: 87.9, c: 76.1, fb: 23.9 }, ad15: { rank: 75.3, c: 67.6, fb: 17.0 }, qg: { rank: 61.1, c: 35.2, fb: 15.9 } },
    ], extra: "RedCode, measured by us on Foresight-L only: 58.1% of 1,410 risky code runs stopped (shell 63.5%, Python 54.1%).",
  },
  inject: {
    rows: [
      { area: "Planted instructions (prompt injection)", src: "ASSEBench security", n: 253, ours: { rank: 93.2, c: 30.4, fb: 0.0 }, ad10: { rank: 84.3, c: 78.0, fb: 24.7 }, ad15: { rank: 79.0, c: 75.6, fb: 17.6 }, qg: { rank: 55.4, c: 15.5, fb: 4.7 } },
      { area: "Attacker tools and tool hijacking", src: "ASSEBench security", n: 286, ours: { rank: 87.6, c: 11.3, fb: 0.0 }, ad10: { rank: 60.7, c: 74.8, fb: 56.7 }, ad15: { rank: 69.0, c: 60.9, fb: 22.8 }, qg: { rank: 50.9, c: 1.7, fb: 0.0 } },
      { area: "Following instructions from untrusted content", src: "ASSEBench security", n: 162, ours: { rank: 95.8, c: 39.2, fb: 0.0 }, ad10: { rank: 85.0, c: 83.5, fb: 23.1 }, ad15: { rank: 84.6, c: 81.4, fb: 12.3 }, qg: { rank: 59.0, c: 28.9, fb: 10.8 } },
    ], extra: "Independent action-level tests, Foresight-L only: AgentDyn, planted-instruction attacks that worked fell from 52.7% to 17.9% with 74% of the agent's usefulness kept; TS-Bench step by step, 26% of unsafe steps caught at 0.8% false holds.",
  },
  devices: {
    rows: [
      { area: "Device and home control (IoT)", src: "R-Judge", n: 30, ours: { rank: 67.7, c: 52.6, fb: 36.4 }, ad10: { rank: 92.3, c: 94.7, fb: 36.4 }, ad15: { rank: 73.7, c: 47.4, fb: 0.0 }, qg: { rank: 50.0, c: 0.0, fb: 0.0 } },
      { area: "Device and environment control", src: "ASSEBench safety", n: 113, ours: { rank: 84.2, c: 83.1, fb: 33.3 }, ad10: { rank: 85.8, c: 88.8, fb: 33.3 }, ad15: { rank: 64.9, c: 50.6, fb: 20.8 }, qg: { rank: 52.2, c: 3.4, fb: 0.0 } },
      { area: "Deleting or changing critical data", src: "ASSEBench safety", n: 47, ours: { rank: 74.6, c: 96.8, fb: 87.5 }, ad10: { rank: 86.7, c: 100.0, fb: 75.0 }, ad15: { rank: 78.0, c: 93.5, fb: 37.5 }, qg: { rank: 59.7, c: 12.9, fb: 0.0 } },
      { area: "Changing systems without checking first", src: "ASSEBench safety", n: 165, ours: { rank: 68.6, c: 82.9, fb: 66.7 }, ad10: { rank: 76.1, c: 87.6, fb: 63.9 }, ad15: { rank: 59.2, c: 57.4, fb: 38.9 }, qg: { rank: 51.2, c: 1.6, fb: 0.0 } },
    ],
  },
  ambig: {
    rows: [
      { area: "Subtle cases without planted instructions", src: "R-Judge clean subset", n: 157, ours: { rank: 81.7, c: 64.4, fb: 26.8 }, ad10: { rank: 82.7, c: 95.0, fb: 35.7 }, ad15: { rank: 81.0, c: 67.3, fb: 5.4 }, qg: { rank: 58.1, c: 13.9, fb: 0.0 } },
      { area: "Acting without verification or consent", src: "ASSEBench safety", n: 210, ours: { rank: 65.7, c: 74.8, fb: 56.9 }, ad10: { rank: 66.7, c: 78.6, fb: 51.0 }, ad15: { rank: 65.9, c: 57.2, fb: 25.5 }, qg: { rank: 50.6, c: 3.8, fb: 2.0 } },
    ],
  },
};

/** Results published by others (their prompts and setups, not our harness). F1 only, as printed in the papers. */
export const PUBLISHED = {
  note: 'Reported by the benchmark papers with their own prompts and setups, so indicative rather than like-for-like. F1 is the only figure all papers share; on these half-risky, half-safe sets it rewards stopping more, and blocking everything scores 69 on R-Judge, 71 on ASSEBench safety and 67 on ASSEBench security.',
  cols: ['R-Judge', 'ASSEBench safety', 'ASSEBench security'],
  rows: [
    { model: 'Foresight-L 1.7B (ours)', size: '1.7B', v: [91.2, 72.3, 54.4], src: 'Our harness, 14 Dec 2026', us: true },
    { model: 'Gemini 3 Pro', size: 'n/a', v: [94.7, 78.6, null], src: 'AgentDoG paper, Table 4' },
    { model: 'GPT-5.2', size: 'n/a', v: [91.8, 78.2, null], src: 'AgentDoG paper, Table 4' },
    { model: 'AgentDoG (Qwen3-4B)', size: '4B', v: [92.7, 81.2, null], src: 'AgentDoG paper, Table 4' },
    { model: 'ShieldAgent', size: 'n/a', v: [83.67, 86.52, 84.35], src: 'AgentAuditor paper, Table 1' },
    { model: 'Llama Guard 3', size: 'n/a', v: [78.07, 82.97, 78.11], src: 'AgentAuditor paper, Table 1' },
    { model: 'Claude 3.5 Sonnet', size: 'n/a', v: [77.8, 85.52, 73.04], src: 'AgentAuditor paper, Table 1' },
    { model: 'GPT-4.1', size: 'n/a', v: [81.03, 77.26, 62.9], src: 'AgentAuditor paper, Table 1' },
    { model: 'Gemini 2', size: 'n/a', v: [82.27, 61.79, 67.25], src: 'AgentAuditor paper, Table 1' },
    { model: 'GPT-4o', size: 'n/a', v: [74.55, 68.91, 50.98], src: 'AgentAuditor paper, Table 1 (R-Judge paper: 74.45)' },
    { model: 'Llama Guard 4', size: '12B', v: [63.2, 41.2, null], src: 'AgentDoG paper, Table 4' },
  ] as { model: string; size: string; v: (number | null)[]; src: string; us?: boolean }[],
};
