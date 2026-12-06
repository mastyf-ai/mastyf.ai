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
  scope: { kind: 'machine', label: 'laptop', machines: 1 },
  clock: { checked: true, offsetMs: 12, answered: ['samay1.nic.in'], configured: ['samay1.nic.in'], usesNicNpl: true },
  location: { storedAt: 'this machine', region: null, timezone: 'Asia/Kolkata', inIndia: true, basis: 'confirmed by the operator (data location IN)' },
  log: { available: true, total: 1200, blocked: 14, flagged: 0, oldest: '2026-01-01T00:00:00.000Z', newest: '2026-12-06T00:00:00.000Z', spanDays: 339 },
  retentionDays: 365,
  policy: { path: '/p.yaml', rules: 12, blockingRules: 10, reviewRules: 0 },
  humanReview: { flagged: 0, reviewRulesConfigured: false },
  redaction: { secretsRedacted: true, encryptedAtRest: false },
  receipts: { signed: { source: 'proxy', present: false, receipts: 0, chains: 0, valid: false }, shield: { present: false, entries: 0, valid: false } },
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
    expect(find(base(), 'cert-in', 'logs').finding).toContain('confirmed by the operator');
  });
});

describe('assessments', () => {
  it('needs signed receipts to fully evidence record-keeping', () => {
    expect(find(base(), 'eu-ai-act', 'art12').status).toBe('partial');
    expect(find(base({ receipts: { signed: { source: 'proxy', present: false, receipts: 0, chains: 0, valid: false }, shield: { present: true, entries: 88, valid: true } } }), 'eu-ai-act', 'art12')).toMatchObject({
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
    expect(find(base(), 'rbi-free-ai', 'rec14').status).toBe('organisational');
    expect(find(base(), 'cert-in', 'clock').status).toBe('evidenced');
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
    const e = gatherEvidence({ servers: [], dbPath, policyPath: policy, home, mastyfAiHome: path.join(home, '.mastyf-ai') });
    expect(e.log).toMatchObject({ available: true, total: 2, blocked: 1 });
    expect(e.recentBlocks).toEqual([expect.objectContaining({ tool: 'pay', rule: 'money' })]);
    expect(e.policy).toMatchObject({ rules: 2, blockingRules: 1, reviewRules: 1 });
    expect(e.receipts.signed.present).toBe(false);
    expect(e.receipts.shield.present).toBe(false);
  });
});

describe('the pack', () => {
  it('cites every framework, shows the reporting clocks and a digest of the evidence', () => {
    const e = base();
    const html = renderCompliancePack({ evidence: e, results: assess(e, FRAMEWORKS), hostname: 'h', version: '4.1.14', site: 'https://www.mastyf.ai', logo: loadBrandMarks() });
    for (const s of ['Regulation (EU) 2024/1689', 'Digital Personal Data Protection Act, 2023', 'FREE-AI', 'CERT-In Directions', 'Art. 26(6)', 'Rule 6', 'Direction (iv)']) expect(html).toContain(s);
    expect(html).toContain('2026-12-05 16:00 UTC'); // 6 h after the block
    expect(html).toContain('Rec. 23');
    expect(html).toContain('13 August 2025');
    expect(html).toContain('2026-12-08 10:00 UTC'); // 72 h after
    expect(html).toContain(evidenceDigest(e));
    expect(html).toContain('not legal advice');
    expect(html).toContain('alt="Mastyf"');
  });
});

describe('signed receipts from the proxy', () => {
  it('signs every decision, verifies against the machine key, and catches tampering, removal and a forged key', async () => {
    const rb = await import('../../src/audit/receipt-builder.js');
    vi.stubEnv('MASTYF_AI_HOME', path.join(home, 'mh'));
    rb.resetReceiptChainForTests();
    for (const [action, reason] of [['pass', ''], ['block', 'token=ghp_abcdefghijklmnopqrstuvwxyz0123456789 leaked'], ['pass', '']] as const) {
      rb.buildReceipt({ action, toolName: 't', serverName: 's', rule: action === 'block' ? 'secret' : '', reason, timestamp: new Date().toISOString(), requestId: '1' });
    }
    const dir = rb.receiptsDir(path.join(home, 'mh'));
    const [file] = fs.readdirSync(dir);
    const lines = fs.readFileSync(path.join(dir, file!), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(rb.verifyReceipts(path.join(home, 'mh'))).toMatchObject({ present: true, receipts: 3, files: 1, valid: true });

    const edited = [...lines];
    edited[1] = edited[1]!.replace('"block"', '"pass"');
    fs.writeFileSync(path.join(dir, file!), edited.join('\n') + '\n');
    expect(rb.verifyReceipts(path.join(home, 'mh')).valid).toBe(false);

    fs.writeFileSync(path.join(dir, file!), [lines[0], lines[2]].join('\n') + '\n');
    expect(rb.verifyReceipts(path.join(home, 'mh')).chains[0]!.error).toMatch(/missing or reordered/);

    // a receipt re-signed with another key (carrying its own public key) is refused
    const { generateKeyPairSync, sign, createHash } = await import('node:crypto');
    const other = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const r0 = JSON.parse(lines[0]!);
    const content = JSON.stringify({ chain: r0.chain, chainIndex: 0, action: 'pass', toolName: 't', serverName: 's', rule: '', reason: 'forged', timestamp: r0.timestamp, requestId: '1', previousReceiptHash: null });
    const forged = { ...r0, reason: 'forged', receiptHash: createHash('sha256').update(content).digest('hex'), signature: sign(null, Buffer.from(content), other.privateKey).toString('base64'), publicKey: other.publicKey };
    fs.writeFileSync(path.join(dir, file!), JSON.stringify(forged) + '\n');
    expect(rb.verifyReceipts(path.join(home, 'mh')).valid).toBe(false);
    rb.resetReceiptChainForTests();
  });
});

describe("Shield's ledger", () => {
  it('verifies a ledger the Python gateway wrote, and notices an edit', async () => {
    const { execFileSync } = await import('node:child_process');
    const ledger = path.join(home, 'receipts.jsonl');
    try {
      execFileSync('python3', ['-c', [
        'import sys; sys.path.insert(0, "mastyf_gateway")',
        'from mastyf_gateway.receipts import ExecutionReceiptLedger, ExecutionObservation as O',
        `l = ExecutionReceiptLedger(ledger_path=${JSON.stringify(ledger)})`,
        'b = dict(session_id="s", principal_id="p", tool_name="t", tool_args={"a": 1}, policy_id="p", policy_obj={}, cbac_decision="ALLOW", difc_decision="ALLOW", aia_decision="NOT_EVALUATED")',
        'l.record(request_id="1", arbiter_decision="ALLOW", execution_observation=O.RESPONSE_RECEIVED, reason_code="OK", **b)',
        'l.record(request_id="2", arbiter_decision="BLOCK", execution_observation=O.NOT_SENT, reason_code="X", server_name="gh", total_latency_ms=14, trace_id="t", **b)',
      ].join('\n')], { stdio: 'pipe' });
    } catch {
      return; // no Python with the gateway on this machine: covered by the gateway's own tests
    }
    const { verifyShieldLedger } = await import('../../src/growth/compliance/shield-ledger.js');
    expect(verifyShieldLedger(ledger)).toMatchObject({ present: true, entries: 2, valid: true, blocked: 1 });
    fs.writeFileSync(ledger, fs.readFileSync(ledger, 'utf8').replace('"BLOCK"', '"ALLOW"'));
    expect(verifyShieldLedger(ledger).valid).toBe(false);
  });
});

describe('CERT-In host checks', () => {
  it('clock: evidenced within a second of NIC/NPL and synced to them; partial or gap otherwise', () => {
    expect(find(base(), 'cert-in', 'clock').status).toBe('evidenced');
    expect(find(base({ clock: { checked: true, offsetMs: 40, answered: ['time.nplindia.org'], configured: ['time.apple.com'], usesNicNpl: false } }), 'cert-in', 'clock')).toMatchObject({ status: 'partial', action: expect.stringContaining('samay1.nic.in') });
    expect(find(base({ clock: { checked: true, offsetMs: -4200, answered: ['samay1.nic.in'], configured: [], usesNicNpl: false } }), 'cert-in', 'clock').status).toBe('gap');
    expect(find(base({ clock: { checked: false, offsetMs: null, answered: [], configured: [], usesNicNpl: false } }), 'cert-in', 'clock').status).toBe('partial');
    expect(find(base({ clock: null, scope: { kind: 'workspace', label: 'Acme', machines: 4 } }), 'cert-in', 'clock').status).toBe('partial');
  });

  it('logs: need 180 days and India', async () => {
    const { locationCheck, regionFromHost, configuredTimeServers } = await import('../../src/growth/compliance/host-checks.js');
    expect(find(base({ location: { storedAt: 'mastyf.ai workspace', region: 'us-east-1', timezone: 'UTC', inIndia: false, basis: 'database region us-east-1' } }), 'cert-in', 'logs').status).toBe('gap');
    expect(find(base({ location: { storedAt: 'this machine', region: null, timezone: 'Asia/Kolkata', inIndia: null, basis: 'not confirmed' } }), 'cert-in', 'logs')).toMatchObject({ status: 'partial', action: expect.stringContaining('--data-location IN') });
    expect(find(base(), 'cert-in', 'logs').status).toBe('evidenced');
    expect(regionFromHost('ep-cool-123.ap-south-1.aws.neon.tech')).toBe('ap-south-1');
    expect(locationCheck({ storedAt: 'mastyf.ai workspace', host: 'db.ap-south-1.rds.amazonaws.com' }).inIndia).toBe(true);
    expect(locationCheck({ storedAt: 'this machine', attested: 'in', timezone: 'Asia/Kolkata' })).toMatchObject({ inIndia: true });
    const conf = path.join(home, 'chrony.conf');
    fs.writeFileSync(conf, '# x\nserver samay1.nic.in iburst\npool time.apple.com\n');
    expect(configuredTimeServers([conf])).toEqual(['samay1.nic.in', 'time.apple.com']);
  });
});

describe('RBI FREE-AI', () => {
  it('cites numbered recommendations from the 13 August 2025 report', () => {
    const rbi = FRAMEWORKS.find((f) => f.id === 'rbi-free-ai')!;
    expect(rbi.provisions.map((p) => p.citation)).toEqual(['Rec. 14', 'Rec. 16', 'Rec. 19', 'Rec. 20', 'Rec. 21', 'Rec. 22', 'Rec. 23', 'Rec. 24', 'Rec. 25']);
    expect(rbi.provisions.find((p) => p.id === 'rec23')!.title).toBe('AI Inventory within REs and Sector-Wide Repository');
  });
});

describe('SOC 2', () => {
  it('maps the Trust Services Criteria agents touch, and leaves organisation-wide criteria to your process', () => {
    const soc = FRAMEWORKS.find((f) => f.id === 'soc2')!;
    expect(soc.provisions.map((p) => p.citation)).toEqual(['CC6.1', 'CC6.6', 'CC6.7', 'CC6.8', 'CC7.2', 'CC7.3', 'CC7.4', 'CC4.1', 'CC9.2', 'C1.2', 'CC8.1', 'CC1–CC3, CC5']);
    expect(soc.scope).toContain('CPA');
    expect(find(base(), 'soc2', 'cc8-1').status).toBe('organisational');
    expect(find(base(), 'soc2', 'cc1').status).toBe('organisational');
    expect(frameworksFor(['soc2']).map((f) => f.id)).toEqual(['soc2']);
  });

  it('CC6.7 is evidenced only with your own blocking rules, and CC4.1 needs a 12-month record', () => {
    expect(find(base({ policy: { ...base().policy, blockingRules: 0 } }), 'soc2', 'cc6-7').status).toBe('partial');
    expect(find(base({ policy: { ...base().policy, blockingRules: 3 } }), 'soc2', 'cc6-7').status).toBe('evidenced');
    expect(find(base({ retentionDays: 30 }), 'soc2', 'cc4-1')).toMatchObject({ status: 'gap', action: expect.stringContaining('=365') });
  });
});

describe('the proxy signs its decisions', () => {
  it('persistCallRecord writes a verified receipt for an allowed and a blocked call, and nothing when switched off', async () => {
    vi.stubEnv('MASTYF_AI_HOME', path.join(home, 'proxy-home'));
    vi.stubEnv('MASTYF_AI_ACTIVITY_UPLOAD', 'false');
    const rb = await import('../../src/audit/receipt-builder.js');
    rb.resetReceiptChainForTests();
    const { persistCallRecord } = await import('../../src/utils/call-record-cost.js');
    const db = new HistoryDatabase(':memory:');
    const rec = { serverName: 'github', toolName: 'delete_repo', requestTokens: 1, responseTokens: 1, totalTokens: 2, durationMs: 3, timestamp: new Date().toISOString() };
    await persistCallRecord(db, rec, { id: 7 });
    await persistCallRecord(db, { ...rec, blocked: true, blockRule: 'no-delete', blockReason: 'deletes a repository' }, { id: 8 });
    const v = rb.verifyReceipts(path.join(home, 'proxy-home'));
    expect(v).toMatchObject({ present: true, receipts: 2, valid: true });
    const lines = fs.readFileSync(path.join(rb.receiptsDir(path.join(home, 'proxy-home')), fs.readdirSync(rb.receiptsDir(path.join(home, 'proxy-home')))[0]!), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((l) => [l.action, l.requestId, l.rule])).toEqual([['pass', '7', ''], ['block', '8', 'no-delete']]);

    vi.stubEnv('MASTYF_AI_RECEIPTS', 'false');
    await persistCallRecord(db, rec, { id: 9 });
    expect(rb.verifyReceipts(path.join(home, 'proxy-home')).receipts).toBe(2);
    db.close();
    rb.resetReceiptChainForTests();
  });
});
