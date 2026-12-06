/**
 * What the proxy recorded on this machine, read straight from its history database in read-only
 * mode (a running proxy keeps writing). Counts, tools and rules only: argument snippets may be
 * encrypted at rest and are not needed here.
 */
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { resolveMastyfAiDbPath } from '../utils/mastyf-ai-db-path.js';

export interface ToolUse {
  server: string;
  tool: string;
  calls: number;
  blocked: number;
  flagged: number;
}

export interface LocalActivity {
  available: boolean;
  dbPath: string;
  since: string;
  total: number;
  blocked: number;
  flagged: number;
  /** Allowed calls: what a consequence model would judge. */
  allowed: number;
  servers: string[];
  tools: ToolUse[];
  blockRules: Array<{ rule: string; count: number }>;
  byDay: Array<{ day: string; calls: number; blocked: number }>;
}

export function readLocalActivity(opts: { days?: number; dbPath?: string; now?: Date } = {}): LocalActivity {
  const days = opts.days ?? 7;
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - days * 86_400_000);
  const dbPath = opts.dbPath ?? resolveMastyfAiDbPath();
  const empty: LocalActivity = {
    available: false, dbPath, since: since.toISOString(), total: 0, blocked: 0, flagged: 0, allowed: 0, servers: [], tools: [], blockRules: [], byDay: [],
  };
  if (dbPath === ':memory:' || !fs.existsSync(dbPath)) return empty;
  let db: Database.Database | null = null;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    db.pragma('busy_timeout = 2000');
    const cols = new Set((db.prepare(`PRAGMA table_info(call_records)`).all() as Array<{ name: string }>).map((c) => c.name));
    if (!cols.has('server_name')) return empty;
    const blockedCol = cols.has('blocked') ? 'blocked' : '0';
    const flaggedCol = cols.has('flagged') ? 'flagged' : '0';
    const ruleCol = cols.has('block_rule') ? 'block_rule' : 'NULL';
    // created_at is SQLite datetime('now') text in UTC: 'YYYY-MM-DD HH:MM:SS'.
    const sinceSql = since.toISOString().replace('T', ' ').slice(0, 19);
    const tools = db
      .prepare(
        `SELECT server_name AS server, tool_name AS tool, count(*) AS calls,
                sum(CASE WHEN ${blockedCol} = 1 THEN 1 ELSE 0 END) AS blocked,
                sum(CASE WHEN ${flaggedCol} = 1 THEN 1 ELSE 0 END) AS flagged
         FROM call_records WHERE created_at >= ? GROUP BY server_name, tool_name ORDER BY calls DESC`,
      )
      .all(sinceSql) as ToolUse[];
    const blockRules = db
      .prepare(
        `SELECT ${ruleCol} AS rule, count(*) AS count FROM call_records
         WHERE created_at >= ? AND ${blockedCol} = 1 AND ${ruleCol} IS NOT NULL GROUP BY rule ORDER BY count DESC LIMIT 10`,
      )
      .all(sinceSql) as Array<{ rule: string; count: number }>;
    const byDay = db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day, count(*) AS calls, sum(CASE WHEN ${blockedCol} = 1 THEN 1 ELSE 0 END) AS blocked
         FROM call_records WHERE created_at >= ? GROUP BY day ORDER BY day`,
      )
      .all(sinceSql) as Array<{ day: string; calls: number; blocked: number }>;
    const total = tools.reduce((n, t) => n + Number(t.calls), 0);
    const blocked = tools.reduce((n, t) => n + Number(t.blocked), 0);
    const flagged = tools.reduce((n, t) => n + Number(t.flagged), 0);
    return {
      available: true,
      dbPath,
      since: since.toISOString(),
      total,
      blocked,
      flagged,
      allowed: total - blocked,
      servers: [...new Set(tools.map((t) => t.server))],
      tools,
      blockRules,
      byDay,
    };
  } catch {
    return empty;
  } finally {
    db?.close();
  }
}

/** Tool names each server has been called with, for the damage map. */
export function calledToolsByServer(activity: LocalActivity): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const t of activity.tools) out.set(t.server, [...(out.get(t.server) ?? []), t.tool]);
  return out;
}
