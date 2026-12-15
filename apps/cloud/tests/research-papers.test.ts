import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAPERS, PAPER_PDF_URL, ZENODO_DOI, ZENODO_URL } from '@/lib/product-links';

const root = process.cwd();
const read = (name: string) => readFileSync(join(root, name), 'utf8');

describe('the research page', () => {
  it('cites the newest Zenodo version of the paper (record 22895043), not the old 22501491', () => {
    expect(ZENODO_URL).toBe('https://zenodo.org/records/22895043');
    expect(ZENODO_DOI).toBe('10.5281/zenodo.22895043');
    expect(PAPER_PDF_URL).toContain('/records/22895043/files/mastyf_guard_1.5B.pdf');
    for (const dir of ['app', 'components', 'lib']) {
      const hits = (readdirSync(join(root, dir), { recursive: true }) as string[])
        .filter((f) => /\.(ts|tsx)$/.test(f))
        .filter((f) => read(join(dir, f)).includes('22501491'));
      expect(hits, `${dir} still cites the old record`).toEqual([]);
    }
  });

  it('shows every page of the new version in the reader window', () => {
    const pages = readdirSync(join(root, 'public/paper/pages')).filter((f) => /^page-\d\d\.webp$/.test(f));
    expect(pages).toHaveLength(42);
    expect(read('components/research/PaperReader.tsx')).toContain('const PAGE_COUNT = 42;');
    expect(existsSync(join(root, 'public/paper/mastyf-guard.pdf'))).toBe(true);
  });

  it('no longer serves the withdrawn Foresight-L benchmark report (v1.0, December 2026)', () => {
    expect(existsSync(join(root, 'public/paper/foresight-l-benchmarks-v1.0.pdf'))).toBe(false);
    expect(existsSync(join(root, 'public/paper/foresight-l-pages'))).toBe(false);
    for (const dir of ['app', 'components', 'lib']) {
      const hits = (readdirSync(join(root, dir), { recursive: true }) as string[])
        .filter((f) => /\.(ts|tsx)$/.test(f))
        .filter((f) => /foresight-l-benchmarks|zenodo\.24770344/.test(read(join(dir, f))));
      expect(hits, `${dir} still links the withdrawn report`).toEqual([]);
    }
  });

  it("lists the founder's Mastyf papers, each with working links", () => {
    const titles = PAPERS.map((p) => p.title);
    expect(titles).toContain('Capability-Mediated Perimeters for Secure AI Agent Tool Execution');
    for (const p of PAPERS) {
      expect(p.links.length).toBeGreaterThan(0);
      for (const l of p.links) {
        if (l.href.startsWith('/')) {
          const path = l.href.split('#')[0];
          if (path.endsWith('.pdf')) expect(existsSync(join(root, 'public', path)), l.href).toBe(true);
        } else expect(l.href).toMatch(/^https:\/\//);
      }
    }
    expect(read('app/research/page.tsx')).toContain('PAPERS.map');
  });
});

describe('the Vercel upload', () => {
  // .vercelignore uses gitignore rules; an unanchored folder name matches at every depth.
  const rules = readFileSync(join(root, '../../.vercelignore'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  it('anchors project folders to the repo root so same-named app folders still ship', () => {
    for (const name of ['paper', 'reports', 'benchmarks', 'figures', 'data', 'scenarios']) {
      expect(rules, name).not.toContain(name);
    }
  });

  it('keeps the PDFs the site serves', () => {
    expect(rules).toContain('*.pdf');
    expect(rules).toContain('!apps/cloud/public/**/*.pdf');
  });
});
