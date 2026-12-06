/**
 * Batch lookup for the open-source CLI and the CI check: what Certified already knows about the MCP
 * servers on a machine or in a repo. Reads the database only (no registry or scoring calls), so it
 * answers in one round trip; a server Certified has never seen is queued for the nightly scorer.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { ensureCertifiedSchema } from '@/lib/certified-schema';
import { parsePackageId } from '@/lib/package-ref';

export const MAX_LOOKUP = 50;

export type LookupRequest = { id: string; version?: string | null };

export type LookupResult = {
  /** As asked. */
  query: string;
  id: string | null;
  status: 'scored' | 'queued' | 'invalid';
  score: number | null;
  grade: string | null;
  scoredVersion: string | null;
  latestVersion: string | null;
  /** A newer release exists than the one scored. */
  outdated: boolean;
  pinnedVersion: string | null;
  /** The machine pins a release older than the newest. */
  pinnedBehind: boolean;
  cves: { total: number; critical: number; high: number } | null;
  liveProbe: string | null;
  criticalLiveFindings: string[];
  computedAt: string | null;
  url: string | null;
};

type Check = Record<string, unknown> & { id?: string };

/** Pure: one result from the newest score row (or none). Exported for tests. */
export function toLookupResult(
  query: string,
  pinned: string | null,
  id: string | null,
  row: { version: string; score: number; grade: string; checks: unknown; computed_at: string | Date; registry_latest: string | null } | null,
  queued: boolean,
): LookupResult {
  const base: LookupResult = {
    query,
    id,
    status: id ? (row ? 'scored' : queued ? 'queued' : 'queued') : 'invalid',
    score: null,
    grade: null,
    scoredVersion: null,
    latestVersion: null,
    outdated: false,
    pinnedVersion: pinned,
    pinnedBehind: false,
    cves: null,
    liveProbe: null,
    criticalLiveFindings: [],
    computedAt: null,
    url: id ? `/certified/${encodeURIComponent(id)}` : null,
  };
  if (!row) return base;
  const checks = (Array.isArray(row.checks) ? row.checks : []) as Check[];
  const cve = checks.find((c) => c.id === 'cve-scan');
  const live = checks.find((c) => c.id === 'live-probe');
  const findings = ((live?.behaviour as { findings?: Array<{ severity: string; title: string }> } | undefined)?.findings ?? [])
    .filter((f) => f.severity === 'critical')
    .map((f) => f.title);
  const latest = row.registry_latest || row.version;
  return {
    ...base,
    status: 'scored',
    score: Number(row.score),
    grade: row.grade,
    scoredVersion: row.version,
    latestVersion: latest,
    outdated: Boolean(row.registry_latest && row.registry_latest !== row.version),
    pinnedBehind: Boolean(pinned && latest && pinned !== latest),
    cves:
      cve && cve.status === 'ok'
        ? { total: Number(cve.total ?? 0) || 0, critical: Number(cve.critical ?? 0) || 0, high: Number(cve.high ?? 0) || 0 }
        : null,
    liveProbe: live ? String(live.status) : null,
    criticalLiveFindings: findings,
    computedAt: new Date(row.computed_at).toISOString(),
  };
}

export async function lookupPackages(reqs: LookupRequest[]): Promise<LookupResult[]> {
  await ensureCertifiedSchema();
  const parsed = reqs.slice(0, MAX_LOOKUP).map((r) => ({
    query: String(r.id ?? '').slice(0, 214),
    pinned: r.version ? String(r.version).slice(0, 64) : null,
    ref: parsePackageId(String(r.id ?? '')),
  }));
  const ids = [...new Set(parsed.flatMap((p) => (p.ref ? [p.ref.id] : [])))];
  const byId = new Map<string, { version: string; score: number; grade: string; checks: unknown; computed_at: string | Date; registry_latest: string | null }>();
  const queued = new Set<string>();

  if (ids.length > 0) {
    const list = sql.join(ids.map((id) => sql`${id}`), sql`, `);
    const rows = rowsOf<{ package_name: string; version: string; score: number; grade: string; checks: unknown; computed_at: string | Date; registry_latest: string | null }>(
      await getDb().execute(sql`
        SELECT DISTINCT ON (c.package_name) c.package_name, c.version, c.score, c.grade, c.checks, c.computed_at,
               (SELECT w.registry_latest FROM certified_watch w WHERE w.package_name = c.package_name) AS registry_latest
        FROM package_score_cache c
        WHERE c.package_name IN (${list})
        ORDER BY c.package_name, c.computed_at DESC
      `),
    );
    for (const r of rows) byId.set(r.package_name, r);

    // Never seen: put it on the watch list so the nightly job scores it.
    const unknown = ids.filter((id) => !byId.has(id));
    if (unknown.length > 0) {
      await getDb().execute(sql`
        INSERT INTO certified_watch (package_name, latest_version, checked_at, changed_at, scored, source)
        VALUES ${sql.join(unknown.map((id) => sql`(${id}, '', TIMESTAMPTZ 'epoch', NOW(), FALSE, 'cli')`), sql`, `)}
        ON CONFLICT (package_name) DO NOTHING
      `);
      for (const id of unknown) queued.add(id);
    }
  }

  return parsed.map((p) =>
    toLookupResult(p.query, p.pinned, p.ref?.id ?? null, p.ref ? byId.get(p.ref.id) ?? null : null, p.ref ? queued.has(p.ref.id) : false),
  );
}
