import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARKETPLACES } from '@/lib/marketplaces';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('marketplace listings', () => {
  it('lists every live listing with its exact public URL', () => {
    const byName = Object.fromEntries(MARKETPLACES.map((m) => [m.name, m.href]));
    expect(byName['VS Code Marketplace']).toBe(
      'https://marketplace.visualstudio.com/items?itemName=MastyfLabs.mastyf-shield',
    );
    expect(byName['Open VSX']).toBe('https://open-vsx.org/extension/MastyfLabs/mastyf-shield');
    expect(byName['PyPI']).toBe('https://pypi.org/project/mastyf-ai/');
    expect(byName['GitHub']).toBe('https://github.com/mastyf-ai/mastyf.ai');
  });

  it('links npm only to the free packages, never the server or the paid code', () => {
    const npm = MARKETPLACES.filter((m) => /npmjs/.test(m.href));
    expect(npm.map((m) => m.href)).toEqual(['https://www.npmjs.com/package/@mastyf_ai/guard']);
    for (const m of npm) expect(m.href).toMatch(/@mastyf_ai\/(guard|check)$/);
  });

  it('every listing is https and says what you get there', () => {
    for (const m of MARKETPLACES) {
      expect(m.href.startsWith('https://')).toBe(true);
      expect(m.what.length).toBeGreaterThan(5);
    }
  });

  it('the footer has a "Get Mastyf" column fed by the shared list', () => {
    const footer = read('components/SiteFooter.tsx');
    expect(footer).toContain("title: 'Get Mastyf'");
    expect(footer).toContain('MARKETPLACES');
  });

  it('the download page links every listing', () => {
    const page = read('app/download/page.tsx');
    expect(page).toContain('MARKETPLACES.map');
  });
});
