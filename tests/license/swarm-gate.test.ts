import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(import.meta.dirname, '..', '..');
// Run from source with tsx: building here would rewrite the committed dist/ in the middle of the suite.
const CHECK_PRO = join(REPO, 'src', 'license', 'check-pro.ts');

describe('Security Swarm license gate (removed)', () => {
  it('check-pro always exits 0 (MIT open source)', () => {
    delete process.env.MASTYF_AI_LICENSE_KEY;
    delete process.env.MASTYF_AI_REQUIRE_LICENSE;

    const r = spawnSync(process.execPath, ['--import', 'tsx', CHECK_PRO, 'swarm'], {
      cwd: REPO,
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
  });

  it('gate-pro.mjs is legacy no-op', () => {
    const gate = readFileSync(join(REPO, 'security-swarm/lib/gate-pro.mjs'), 'utf8');
    expect(gate).toMatch(/Legacy Pro gate — removed|MIT open source/i);
  });
});
