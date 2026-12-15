import { classify as raw } from './guard-rules';

export type GuardDecision = 'allow' | 'ask' | 'deny' | 'grey';
export type GuardResult = { decision: GuardDecision; rule: string | null; reason: string };

/** Mastyf Guard's free local rules, run in the browser exactly as in the Claude Code plugin. */
export function classifyGuard(tool: string, input: Record<string, unknown>): GuardResult {
  return raw(tool, input) as GuardResult;
}
