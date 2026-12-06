import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script
import { SYNCED, transform } from '../scripts/sync-compliance.mjs';

describe('compliance definitions', () => {
  it.each(SYNCED as string[])('lib/compliance/%s matches the engine (run scripts/sync-compliance.mjs)', (name) => {
    const src = readFileSync(path.resolve(__dirname, '../../../src/growth/compliance', name), 'utf8');
    const copy = readFileSync(path.resolve(__dirname, '../lib/compliance', name), 'utf8');
    expect(copy).toBe(transform(src, name));
  });
});
