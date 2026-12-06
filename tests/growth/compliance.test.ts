import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gatherEvidence, type ComplianceEvidence } from '../../src/growth/compliance/evidence.js';
import { assess, FRAMEWORKS, frameworksFor } from '../../src/growth/compliance/frameworks.js';
import { evidenceDigest, renderCompliancePack } from '../../src/growth/compliance/pack.js';
import { DEFAULT_RETENTION_DAYS, HistoryDatabase, resolveRetentionDays } from '../../src/database/history-db.js';
import { loadBrandMarks } from '../../src/growth/weekly-report.js';

let home: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'compliance-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

const base = (over: Partial<ComplianceEvidence> = {}): ComplianceEvidence => ({
  generatedAt: '2026-12-06T12:00:00.000Z',
  log: { available: true, total: 1200, blocked: 14, flagged: 0, oldest: '2026-01-01T00:00:00.000Z', newest: '2026-12-06T00:00:00.000Z', spanDays: 339 },
  retentionDays: 365,
  policy: { path: '/p.yaml', rules: 12, blockingRules: 10, reviewRules: 0 },
  humanReview: { flagged: 0, reviewRulesConfigured: false },
  redaction: { secretsRedacted: true, encryptedAtRest: false },
  receipts: { cliChain: { present: false, length: 0, valid: false }, shieldLedger: { present: false, entries: 0 } },
  inventory: { servers: 4, protected: 4, published: 3 },
  recentBlocks: [{ at: '2026-12-05T10:00:00.000Z', server: 'github', tool: 'delete_repository', rule: 'no-delete' }],
  ...over,
});

const find = (e: ComplianceEvidence, fw: string, id: string) =>
  assess(e, frameworksFor([fw as never]))[0]!.results.find((r) => r.provision.id === id)!.assessment;

describe('retention', () => {
  it('keeps the decision log a year by default, which meets DPDP, CERT-In and the EU AI Act', () => {
    vi.stubEnv('MASTYF_AI_RETENTION_DAYS', '');
    expect(DEFAULT_RETENTION_DAYS).toBe(365);
    expect(resolveRetentionDays()).toBe(365);
    vi.stubEnv('MASTYF_AI_RETENTION_DAYS', '90');
    expect(resolveRetentionDays()).toBe(90);
  });

  it('flags a short retention against each rule, with the setting that fixes it', () => {
    const short = base({ retentionDays: 30 });
    expect(find(short, 'cert-in', 'logs')).toMatchObject({ status: 'gap', action: expect.stringContaining('MASTYF_AI_RETENTION_DAYS=180') });
    expect(find(short, 'dpdp', 'r6-logs')).toMatchObject({ status: 'gap', action: expect.stringContaining('=365') });
    expect(find(short, 'eu-ai-act', 'art26-6')).toMatchObject({ status: 'gap', action: expect.stringContaining('=183') });
  });

  it('is evidenced once kept long enough and the log covers the period, partly before', () => {
    expect(find(base(), 'cert-in', 'logs').status).toBe('evidenced');
    expect(find(base({ log: { ...base().log, spanDays: 40 } }), 'dpdp', 'r6-logs').status).toBe('partial');
    expect(find(base(), 'cert-in', 'logs').finding).toContain('within India');
  });
});

describe('assessments', () => {
  it('needs signed receipts to fully evidence record-keeping', () => {
    expect(find(base(), 'eu-ai-act', 'art12').status).toBe('partial');
    expect(find(base({ receipts: { cliChain: { present: false, length: 0, valid: false }, shieldLedger: { present: true, entries: 88 } } }), 'eu-ai-act', 'art12')).toMatchObject({
      status: 'evidenced',
      finding: expect.stringContaining('88'),
    });
  });

  it('wants review rules (or held calls) for human oversight', () => {
    expect(find(base(), 'eu-ai-act', 'art14').status).toBe('partial');
    expect(find(base({ policy: { ...base().policy, reviewRules: 2 }, humanReview: { flagged: 3, reviewRulesConfigured: true } }), 'eu-ai-act', 'art14').status).toBe('evidenced');
  });

  it('never claims organisational duties, and reports gaps when nothing is logged', () => {
    for (const f of FRAMEWORKS) {
      const empty = base({ log: { available: false, total: 0, blocked: 0, flagged: 0, oldest: null, newest: null, spanDays: 0 }, policy: { path: null, rules: 0, blockingRules: 0, reviewRules: 0 } });
      const r = assess(empty, [f])[0]!;
      expect(r.counts.evidenced + r.counts.partial + r.counts.gap + r.counts.organisational).toBe(f.provisions.length);
    }
    expect(find(base(), 'rbi-free-ai', 'policy').status).toBe('organisational');
    expect(find(base(), 'cert-in', 'clock').status).toBe('organisational');
  });
});

describe('evidence from the machine', () => {
  it('reads the decision log, the policy and the Shield ledger', async () => {
    const dbPath = path.join(home, 'history.db');
    const db = new HistoryDatabase(dbPath);
    const rec = { serverName: 's', toolName: 'pay', requestTokens: 1, responseTokens: 1, totalTokens: 2, durationMs: 1, timestamp: new Date().toISOString() };
    await db.addCallRecord(rec);
    await db.addCallRecord({ ...rec, blocked: true, blockRule: 'money' });
    db.close();
    const policy = path.join(home, 'policy.yaml');
    fs.writeFileSync(policy, 'policy:\n  rules:\n    - name: a\n      action: block\n    - name: b\n      action: review\n    - name: c\n      enabled: false\n');
    fs.mkdirSync(path.join(home, '.mastyf'));
    fs.writeFileSync(path.join(home, '.mastyf', 'receipts.jsonl'), '{}\n{}\n');
    const e = gatherEvidence({ servers: [], dbPath, policyPath: policy, home });
    expect(e.log).toMatchObject({ available: true, total: 2, blocked: 1 });
    expect(e.recentBlocks).toEqual([expect.objectContaining({ tool: 'pay', rule: 'money' })]);
    expect(e.policy).toMatchObject({ rules: 2, blockingRules: 1, reviewRules: 1 });
    expect(e.receipts.shieldLedger).toEqual({ present: true, entries: 2 });
  });
});

describe('the pack', () => {
  it('cites every framework, shows the reporting clocks and a digest of the evidence', () => {
    const e = base();
    const html = renderCompliancePack({ evidence: e, results: assess(e, FRAMEWORKS), hostname: 'h', version: '4.1.14', site: 'https://www.mastyf.ai', logo: loadBrandMarks() });
    for (const s of ['Regulation (EU) 2024/1689', 'Digital Personal Data Protection Act, 2023', 'FREE-AI', 'CERT-In Directions', 'Art. 26(6)', 'Rule 6', 'Direction (iv)']) expect(html).toContain(s);
    expect(html).toContain('2026-12-05 16:00 UTC'); // 6 h after the block
    expect(html).toContain('2026-12-08 10:00 UTC'); // 72 h after
    expect(html).toContain(evidenceDigest(e));
    expect(html).toContain('not legal advice');
    expect(html).toContain('alt="Mastyf"');
  });
});
