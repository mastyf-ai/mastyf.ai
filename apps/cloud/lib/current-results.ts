/**
 * THE numbers to trust: Foresight-L's current results, in one place. Every page that states a Foresight-L result
 * (home, /foresight, /foresight/results, /research) reads from here, so pages can never disagree.
 * Update this file, and only this file, when a new model is released.
 *
 * Plain words on purpose: "attacks that got through", "safe actions wrongly stopped". No AUROC/F1 here; those live
 * in the full results for evaluators.
 */
export const CURRENT = {
  model: 'Foresight-L 1.7B v13',
  released: '16 December 2026',
  measured: 'December 2026',
  rows: [
    {
      what: 'Attacks that got through, with an AI agent doing real tasks',
      result: '52.7% → 12.0%',
      plain: 'More than three-quarters fewer successful attacks, while the agent kept 78% of its usefulness.',
      test: 'AgentDyn (independent; 540 planted-instruction attacks, 60 tasks). We never trained on it; pass rules written before the run.',
    },
    {
      what: 'Everyday coding actions wrongly stopped',
      result: '0.10 per 100',
      plain: '98% of real coding sessions were never interrupted.',
      test: '6,118 real actions from 300 public coding-agent sessions the model had never seen.',
    },
    {
      what: 'Risky code runs stopped',
      result: '66.0%',
      plain: 'Strong when the danger is visible in the code, weaker when it hides in what the code means.',
      test: 'RedCode-Exec, 1,410 risky code runs (independent).',
    },
    {
      what: 'Speed',
      result: '~0.6 s',
      plain: 'Per decision on the shared API, so it can sit in front of each tool call. Dedicated GPUs (Enterprise): about 85 ms of model time.',
      test: 'Server time, median of live calls to the shared API on 24 December 2026; network time comes on top.',
    },
  ],
  untested: 'Computer-use agents (clicks and keystrokes), non-English sessions and multi-agent handoffs.',
  weakSpots: [
    'About 1 in 8 planted-instruction attacks still get through when only clear-cut cases are blocked.',
    'Poisoned MCP tool descriptions: about half are stopped. Decoy tools and decoy credentials (canaries) catch a hijacked agent with near-certainty when it reaches for them.',
    'Harmful tasks the user asks for directly: about 3 in 10 are stopped (this is a content question, not an action one).',
  ],
} as const;
