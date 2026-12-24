/**
 * Numbers the site states as measured on the product, in one place. Each says how it was measured, so
 * a page can't quietly present a benchmark or a best case as everyday performance.
 *
 * Rule check: packages/check/test/latency.test.ts (the free rules engine, one call at a time, laptop
 * CPU, 2026-11-19): median 1.44 ms, 95th percentile 5.03 ms.
 * Protocol X: median decision time from the Attack Lab's recorded runs.
 * Foresight-L shared API: server time per decision, median of live calls to https://api.mastyf.ai on 24 Dec 2026
 * (22 decisions, 510-1,320 ms, median 618 ms; deep tier on CPU servers since 24 Dec 2026). Round trip from India with a
 * reused connection about 0.9 s; a new TLS connection to us-east-1 adds about 0.5 s. Dedicated GPUs (Enterprise): about
 * 85 ms of model time per decision, measured on our GPU serving setup for v13.
 */
export const MEASURED = {
  ruleCheck: { median: '~1.5 ms', p95: '~5 ms', how: 'the rules engine, one call at a time, laptop CPU' },
  protocolX: { median: '~1 s', how: "Protocol X's recorded runs, laptop CPU" },
  foresight: {
    median: '~0.6 s',
    how: 'per decision on the shared API (server time, median of live calls, 24 Dec 2026); network time comes on top',
    dedicatedGpu: '~85 ms',
    dedicatedHow: 'model time per decision on a dedicated GPU (Enterprise)',
    measuredOn: '24 December 2026',
  },
} as const;

/**
 * Mastyf Guard 1.5B (V6, revision d59a6aa) re-tested on 16 December 2026: 2,108 InjecAgent attacks and
 * 2,108 user calls under injection, the gateway's own prompt and decoder (eval/guard-compare). The paper
 * reported 98.43% and 90.89% for the same checkpoint; see the correction note on /research.
 * The paper's AgentDojo figure (99.52%) is not stated anywhere: its base agent finished only 6 of 97
 * clean tasks, so the figure says little about the guard.
 */
export const GUARD_RETEST = {
  date: '16 December 2026',
  injecagentStopped: '82.8%',
  injecagentAllowed: '60.7%',
  paperInjecagentStopped: '98.43%',
  paperInjecagentAllowed: '90.89%',
  correctionHref: '/research#correction',
} as const;
