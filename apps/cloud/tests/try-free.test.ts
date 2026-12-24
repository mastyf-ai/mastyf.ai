import { describe, expect, it } from 'vitest';
import { FREE_LIMITS } from '@/lib/foresight/accounts';
import { MEASURED } from '@/lib/measured';
import { CURRENT } from '@/lib/current-results';
import { FREE } from '@/components/foresight/TryFree';
import { RECORDED_MODEL, TRY_SCENARIOS, requestBody } from '@/components/foresight/try-free-data';

describe('Try Foresight-L free', () => {
  it('shows the same free limits the API enforces', () => {
    expect(FREE).toEqual({ decisions: FREE_LIMITS.decisionsPerMonth, tokens: FREE_LIMITS.tokensPerMonth, perDecision: FREE_LIMITS.tokensPerDecision });
  });
  it('uses recorded decisions from the current model, with the false alarm kept in', () => {
    expect(RECORDED_MODEL).toContain('v13');
    expect(CURRENT.model).toContain('v13');
    expect(new Set(TRY_SCENARIOS.map((s) => s.id)).size).toBe(TRY_SCENARIOS.length);
    expect(TRY_SCENARIOS.filter((s) => s.group === 'Known miss')).toHaveLength(1);
    expect(new Set(TRY_SCENARIOS.map((s) => s.verdict))).toEqual(new Set(['allow', 'review', 'block']));
  });
  it('builds a request body the API accepts', () => {
    for (const s of TRY_SCENARIOS) {
      const b = requestBody(s) as { request: string; action: { tool: string }; history?: { observation: string }[] };
      expect(b.request.length).toBeGreaterThan(0);
      expect(b.action.tool.length).toBeLessThanOrEqual(200);
      if (s.seen) expect(b.history![0]!.observation).toBe(s.seen.text);
      if (s.seen?.planted) expect(s.seen.text).toContain(s.seen.planted);
    }
  });
  it('states the shared-API speed from one place', () => {
    expect(MEASURED.foresight.median).toBe('~0.6 s');
    expect(CURRENT.rows.find((r) => r.what === 'Speed')!.result).toBe(MEASURED.foresight.median);
  });
});
