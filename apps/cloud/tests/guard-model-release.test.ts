import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { GUARD_MODEL_REPO, GUARD_MODEL_URL } from '../lib/guard-model';
import { HF_MODEL_ID, HF_MODEL_URL } from '../lib/product-links';

const root = join(__dirname, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const CARDS = [
  'output/mastyf-guard-1.5b-v2-boundary_sharpened_v6/README.md',
  'distribution/huggingface/README.md',
];

describe('Guard 1.5B is a free research release with one source of truth', () => {
  it('the site links the same checkpoint that licence tokens pin', () => {
    expect(HF_MODEL_ID).toBe(GUARD_MODEL_REPO);
    expect(HF_MODEL_URL).toBe(GUARD_MODEL_URL);
  });

  it('no route or component hardcodes a Guard model repo', () => {
    for (const f of [
      'apps/cloud/app/api/v1/activate/route.ts',
      'apps/cloud/app/api/v1/license/renew/route.ts',
      'apps/cloud/components/landing/stats.ts',
      'apps/cloud/components/landing/PlatformShowcase.tsx',
      'apps/cloud/components/landing/InteractiveModelExplorer.tsx',
    ]) {
      expect(read(f), f).not.toMatch(/Rudraneel93\/mastyf-guard/);
    }
  });

  it('activation no longer grants Hugging Face access', () => {
    expect(read('apps/cloud/app/api/v1/activate/route.ts')).not.toMatch(/bindAndGrantHFAccess|hf-binding-service/);
    expect(existsSync(join(root, 'apps/cloud/lib/hf-binding-service.ts'))).toBe(false);
  });

  it.each(CARDS)('%s sells nothing and links no local files', (card) => {
    const text = read(card);
    expect(text).not.toMatch(/lemonsqueezy/i);
    expect(text).not.toMatch(/₹\s?2,500/);
    expect(text).not.toMatch(/file:\/\//);
    expect(text).toMatch(/license_link: LICENSE\.md/);
  });

  it('both card copies are identical', () => {
    expect(read(CARDS[0])).toBe(read(CARDS[1]));
  });
});
