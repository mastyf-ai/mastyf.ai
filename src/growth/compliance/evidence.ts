/**
 * The evidence a machine running Mastyf can show an auditor, gathered locally: the decision log
 * (every tool call checked, with what was decided), how long it is kept, the policy enforced before
 * calls run, holds for human review, redaction, signed receipts and the MCP server inventory.
 * Read-only; nothing here leaves the machine.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { load } from 'js-yaml';
import { resolveMastyfAiDbPath } from '../../utils/mastyf-ai-db-path.js';
import { resolveRetentionDays } from '../../database/history-db.js';
import { verifyChain } from '../../audit/receipt-builder.js';
import type { InstalledServer } from '../inventory.js';

export interface BlockedAction {
  at: string;
  server: string;
  tool: string;
  rule: string | null;
}

export interface ComplianceEvidence {
  generatedAt: string;
  log: {
    available: boolean;
    total: number;
    blocked: number;
    flagged: number;
    oldest: string | null;
    newest: string | null;
    /** Days between the oldest and newest record. */
    spanDays: number;
  };
  /** MASTYF_AI_RETENTION_DAYS (default 30): how long the decision log is kept. */
  retentionDays: number;
  policy: { path: string | null; rules: number; blockingRules: number; reviewRules: number };
  humanReview: { flagged: number; reviewRulesConfigured: boolean };
  redaction: { secretsRedacted: true; encryptedAtRest: boolean };
  receipts: { cliChain: { present: boolean; length: number; valid: boolean }; shieldLedger: { present: boolean; entries: number } };
  inventory: { servers: number; protected: number; published: number };
  /** Blocked calls in the last 30 days, newest first: candidates to triage for reportable incidents. */
  recentBlocks: BlockedAction[];
}

const sqlTime = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 19);
const fromSql = (s: string | null) => (s ? new Date(s.replace(' ', 'T') + 'Z').toISOString() : null);

function readLog(dbPath: string, now: Date): Pick<ComplianceEvidence, 'log' | 'recentBlocks'> {
  const empty = { log: { available: false, total: 0, blocked: 0, flagged: 0, oldest: null, newest: null, spanDays: 0 }, recentBlocks: [] };
  if (dbPath === ':memory:' || !fs.existsSync(dbPath)) return empty;
  let db: Database.Database | null = null;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    db.pragma('busy_timeout = 2000');
    const cols = new Set((db.prepare('PRAGMA table_info(call_records)').all() as Array<{ name: string }>).map((c) => c.name));
    if (!cols.has('server_name')) return empty;
    const blocked = cols.has('blocked') ? 'blocked' : '0';
    const flagged = cols.has('flagged') ? 'flagged' : '0';
    const rule = cols.has('block_rule') ? 'block_rule' : 'NULL';
    const row = db
      .prepare(
        `SELECT count(*) AS total, sum(CASE WHEN ${blocked} = 1 THEN 1 ELSE 0 END) AS blocked,
                sum(CASE WHEN ${flagged} = 1 THEN 1 ELSE 0 END) AS flagged, min(created_at) AS oldest, max(created_at) AS newest
         FROM call_records`,
      )
      .get() as { total: number; blocked: number | null; flagged: number | null; oldest: string | null; newest: string | null };
    const recent = db
      .prepare(
        `SELECT created_at AS at, server_name AS server, tool_name AS tool, ${rule} AS rule FROM call_records
         WHERE ${blocked} = 1 AND created_at >= ? ORDER BY created_at DESC LIMIT 25`,
      )
      .all(sqlTime(new Date(now.getTime() - 30 * 86_400_000))) as Array<{ at: string; server: string; tool: string; rule: string | null }>;
    const oldest = fromSql(row.oldest);
    const newest = fromSql(row.newest);
    return {
      log: {
        available: row.total > 0,
        total: Number(row.total),
        blocked: Number(row.blocked ?? 0),
        flagged: Number(row.flagged ?? 0),
        oldest,
        newest,
        spanDays: oldest && newest ? Math.floor((Date.parse(newest) - Date.parse(oldest)) / 86_400_000) : 0,
      },
      recentBlocks: recent.map((r) => ({ at: fromSql(r.at)!, server: r.server, tool: r.tool, rule: r.rule })),
    };
  } catch {
    return empty;
  } finally {
    db?.close();
  }
}

type Rule = { name?: string; action?: string; enabled?: boolean };

function readPolicy(policyPath: string | null): ComplianceEvidence['policy'] {
  if (!policyPath || !fs.existsSync(policyPath)) return { path: null, rules: 0, blockingRules: 0, reviewRules: 0 };
  try {
    const raw = load(fs.readFileSync(policyPath, 'utf8')) as { policy?: { rules?: Rule[] }; rules?: Rule[] } | null;
    const rules = (raw?.policy?.rules ?? raw?.rules ?? []).filter((r) => r && r.enabled !== false);
    const action = (r: Rule) => String(r.action ?? 'block').toLowerCase();
    return {
      path: policyPath,
      rules: rules.length,
      blockingRules: rules.filter((r) => ['block', 'deny'].includes(action(r))).length,
      reviewRules: rules.filter((r) => ['review', 'hold', 'approve', 'require_approval', 'escalate'].includes(action(r))).length,
    };
  } catch {
    return { path: policyPath, rules: 0, blockingRules: 0, reviewRules: 0 };
  }
}

function shieldLedger(home: string): ComplianceEvidence['receipts']['shieldLedger'] {
  const file = path.join(home, '.mastyf', 'receipts.jsonl');
  try {
    const text = fs.readFileSync(file, 'utf8');
    return { present: true, entries: text.split('\n').filter((l) => l.trim()).length };
  } catch {
    return { present: false, entries: 0 };
  }
}

export function gatherEvidence(opts: {
  servers: InstalledServer[];
  policyPath?: string | null;
  dbPath?: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  now?: Date;
}): ComplianceEvidence {
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();
  const now = opts.now ?? new Date();
  const { log, recentBlocks } = readLog(opts.dbPath ?? resolveMastyfAiDbPath(), now);
  const policyPath = opts.policyPath ?? env.MASTYF_AI_POLICY_PATH ?? null;
  const policy = readPolicy(policyPath);
  let chain = { present: false, length: 0, valid: false };
  try {
    if (fs.existsSync(path.join(home, '.mastyf-ai', 'receipts'))) {
      const v = verifyChain();
      chain = { present: v.chainLength > 0, length: v.chainLength, valid: v.valid && !v.tampered };
    }
  } catch {
    /* unreadable chain counts as absent */
  }
  return {
    generatedAt: now.toISOString(),
    log,
    retentionDays: resolveRetentionDays(),
    policy,
    humanReview: { flagged: log.flagged, reviewRulesConfigured: policy.reviewRules > 0 },
    redaction: {
      secretsRedacted: true,
      encryptedAtRest: env.MASTYF_AI_DB_ENCRYPT_AUDIT_ARGS === 'true' || Boolean(env.MASTYF_AI_DB_ENCRYPTION_KEY),
    },
    receipts: { cliChain: chain, shieldLedger: shieldLedger(home) },
    inventory: {
      servers: opts.servers.length,
      protected: opts.servers.filter((s) => s.wrappedBy).length,
      published: opts.servers.filter((s) => s.pkg).length,
    },
    recentBlocks,
  };
}
