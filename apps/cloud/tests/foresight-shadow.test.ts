import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { statements } from '@/lib/certified-schema';
import { FORESIGHT_SHADOW_MIGRATION } from '@/lib/growth/foresight-shadow-schema';
import { foresightShadowCap, snippetArgs } from '@/lib/growth/foresight-shadow';
import { FUNNEL_STAGES } from '@/lib/growth/funnel';

describe('Foresight-L shadow verdicts', () => {
  it('schema matches its migration file and only creates', () => {
    expect(FORESIGHT_SHADOW_MIGRATION.sql).toBe(readFileSync(path.resolve(__dirname, '../db/migrations', FORESIGHT_SHADOW_MIGRATION.name), 'utf8'));
    for (const s of statements(FORESIGHT_SHADOW_MIGRATION.sql)) expect(s).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS/);
  });

  it('free workspaces get 200 a month unless configured', () => {
    expect(foresightShadowCap({})).toBe(200);
    expect(foresightShadowCap({ FORESIGHT_SHADOW_FREE_CAP: '50' })).toBe(50);
    expect(foresightShadowCap({ FORESIGHT_SHADOW_FREE_CAP: 'x' })).toBe(200);
  });

  it('sends the redacted snippet as arguments: JSON objects as they are, anything else as a summary', () => {
    expect(snippetArgs('{"to": "a@b.c", "amount": 5}')).toEqual({ to: 'a@b.c', amount: 5 });
    expect(snippetArgs('rm -rf [REDACTED]')).toEqual({ summary: 'rm -rf [REDACTED]' });
    expect(snippetArgs('[1,2]')).toEqual({ summary: '[1,2]' });
    expect(snippetArgs(null)).toEqual({});
  });

  it('has its own funnel stage', () => {
    expect(FUNNEL_STAGES).toContain('first_foresight_would_block');
  });
});
