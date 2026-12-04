import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { wantsPosterOnly } from '@/components/site/BgVideo';

describe('background footage', () => {
  it('plays on 3G and 4G, which is how Chrome labels most high-latency mobile and Wi-Fi connections', () => {
    expect(wantsPosterOnly(false, { effectiveType: '3g' })).toBe(false);
    expect(wantsPosterOnly(false, { effectiveType: '4g' })).toBe(false);
    expect(wantsPosterOnly(false, undefined)).toBe(false);
  });
  it('shows only the still for Data Saver, 2G and Reduce Motion', () => {
    expect(wantsPosterOnly(false, { saveData: true, effectiveType: '4g' })).toBe(true);
    expect(wantsPosterOnly(false, { effectiveType: '2g' })).toBe(true);
    expect(wantsPosterOnly(false, { effectiveType: 'slow-2g' })).toBe(true);
    expect(wantsPosterOnly(true, { effectiveType: '4g' })).toBe(true);
  });
  it.each([
    'app/protocol-x/page.tsx', 'app/authority/page.tsx', 'app/research/page.tsx', 'app/attack-lab/page.tsx',
    'app/docs/page.tsx', 'app/funding/page.tsx', 'app/certified/page.tsx', 'app/download/page.tsx',
    'components/pricing/PricingGuide.tsx', 'components/pricing/FreeVsPaid.tsx', 'components/docs/DocPage.tsx',
  ])('%s has footage behind its sections', (file) => {
    const src = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    expect(src).toMatch(/<Ambient media="/);
  });
});
