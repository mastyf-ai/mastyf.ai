import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decisionMap } from '@/lib/foresight/console/analytics';
import type { Receipt } from '@/lib/foresight/console/types';
import { READY, ROUTES, RUN } from '@/components/foresight/walkthrough-data';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('Foresight-L setup walkthrough', () => {
  it('covers every connect route the console offers, and leads with any agent', () => {
    const console_ = [...read('components/foresight-console/Onboarding.tsx').matchAll(/^ {6}id: '([^']+)'/gm)].map((m) => m[1]);
    expect(console_.length).toBeGreaterThan(3);
    expect(ROUTES.map((r) => r.id).sort()).toEqual(console_.sort());
    expect(ROUTES[0].label).toContain('Any agent');
  });
  it('quotes the same readiness bar as the Shadow report', () => {
    const shadow = read('components/foresight-console/Shadow.tsx');
    expect(shadow).toContain(`At least ${READY.judged} real calls`);
    expect(shadow).toContain(`At least ${READY.labelled} decisions labelled`);
    expect(shadow).toContain(`at least ${READY.agreement}% of the time`);
  });
  it('never prints a real key, or commands that are not in the published CLI', () => {
    const all = JSON.stringify(ROUTES);
    expect(all).not.toMatch(/fsk_[A-Za-z0-9]{6,}/);
    expect(all).not.toMatch(/mastyf-ai (foresight|connect)/);
  });
  it('only shows commands the connect package has', () => {
    const program = read('../../packages/connect/src/bin.ts');
    const used = [...JSON.stringify(ROUTES).matchAll(/npx @mastyf_ai\/connect ?([a-z]*)((?: ?--[a-z-]+)*)/g)];
    expect(used.length).toBeGreaterThan(2);
    for (const [, command] of used) if (command) expect(program).toContain(`command === '${command}'`);
    for (const option of ['config', 'on-error']) expect(program).toContain(option);
  });
  it('shows the recorded run as it was: shadow mode, so nothing stopped', () => {
    const rs = RUN.map(([session_id, tool, verdict], i) => ({ body: { kind: 'decision', seq: i + 1, session_id, tool, verdict, enforce: 'allow' } })) as unknown as Receipt[];
    const m = decisionMap(rs);
    expect(m.total).toBe(22);
    expect(m.tools.reduce((n, t) => n + t.flagged, 0)).toBe(6);
    expect(m.tools.every((t) => t.stopped === 0)).toBe(true);
  });
});
