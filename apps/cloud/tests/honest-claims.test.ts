import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every page and component a visitor can reach that states performance.
const LIVE = [
  'components/landing/HeroSection.tsx',
  'app/shield/page.tsx',
  'app/research/page.tsx',
  'components/landing/stats.ts',
  'components/landing/AcademicPaperHero.tsx',
  'components/docs/Benchmarks.tsx',
  'components/docs/CostCalculator.tsx',
  'components/docs/DecisionConsole.tsx',
  'components/docs/Integrations.tsx',
  'components/docs/PlatformComponents.tsx',
  'app/docs/performance/page.tsx',
];
const read = (name: string) => readFileSync(join(process.cwd(), name), 'utf8');

describe('what the site claims', () => {
  it.each(LIVE)('%s does not claim 4.8 µs decisions (a decision measures about 1.5 ms)', (file) => {
    expect(read(file)).not.toMatch(/4\.8\s*(µs|μs|us)/i);
  });

  it.each(LIVE)('%s makes no untraceable throughput or "tamper-proof" claims', (file) => {
    const text = read(file);
    expect(text).not.toMatch(/330[,.]?000|>330k|330k/);
    expect(text).not.toMatch(/kernel bytecode|hardware-grade|tamper-proof/i);
  });

  it('labels benchmark results as the paper’s, not as independent or verified', () => {
    const bench = read('components/docs/Benchmarks.tsx');
    expect(bench).not.toMatch(/Independent benchmark|Verified performance/);
    expect(bench).not.toMatch(/zero bypass|no false positives/i);
  });

  it.each(LIVE)('%s does not state the withdrawn AgentDojo figure (99.52%)', (file) => {
    expect(read(file)).not.toMatch(/99\.52/);
  });

  it.each(LIVE)('%s states the paper’s 98.43% only as the paper’s, next to the re-test', (file) => {
    for (const line of read(file).split('\n').filter((l) => l.includes('98.43'))) {
      expect(line).toMatch(/paper/i);
    }
  });

  it.each(LIVE)('%s credits no benchmark percentage to Protocol X', (file) => {
    expect(read(file)).not.toMatch(/\d+(\.\d+)?%[^\n]{0,80}with Protocol X/);
  });

  it('gives InjecAgent no 100% figure anywhere', () => {
    for (const file of LIVE) expect(read(file)).not.toMatch(/InjecAgent[^\n]{0,120}\b100\b|value: 100,/);
  });

  it('scopes the paper’s false-alarm result to the set it was measured on', () => {
    expect(read('components/landing/AcademicPaperHero.tsx')).not.toMatch(/zero false alarms<\/strong> on benign workloads/);
  });

  it('links the correction note from the paper section and the research page has it', () => {
    expect(read('components/landing/AcademicPaperHero.tsx')).toMatch(/\/research#correction/);
    expect(read('app/research/page.tsx')).toMatch(/id="correction"/);
  });

  it.each(LIVE)('%s does not say Shield keeps everything on the device (Protocol X and activity go to Mastyf)', (file) => {
    expect(read(file)).not.toMatch(/100% on-device/i);
  });
});
