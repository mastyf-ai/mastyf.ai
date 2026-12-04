/**
 * The queries behind the Certified list: every package that has ever been scored, once each at its
 * newest score. Expired scores stay listed (the card shows how old the score is); opening a package
 * re-scores it. Filters and sorting apply to that newest score.
 */
import { sql, type SQL } from 'drizzle-orm';

export type ListFilters = {
  limit: number;
  offset: number;
  search?: string;
  ecosystem?: 'npm' | 'pypi' | 'docker';
  /** Vulnerability databases answered and listed nothing for the scored release. */
  noKnownCves?: boolean;
  /** The scored release carries a verified build attestation. */
  provenance?: boolean;
  /** The scored release has been run in the live sandbox. */
  liveProbed?: boolean;
  sort?: 'recent' | 'score' | 'downloads';
  /**
   * Join the latest version each registry reported in the nightly check (certified_watch), so the
   * list can tell superseded scores apart without asking registries per page view.
   */
  withRegistry?: boolean;
};

export function recentScoresQueries(opts: ListFilters): { list: SQL; count: SQL } {
  const match = opts.search ? sql`WHERE package_name ILIKE ${'%' + opts.search + '%'}` : sql``;
  const newest = sql`
    SELECT DISTINCT ON (package_name)
           package_name, version, scan_tier, score, level, grade,
           score_report, checks, computed_at, expires_at
    FROM package_score_cache
    ${match}
    ORDER BY package_name, computed_at DESC
  `;
  const where: SQL[] = [];
  if (opts.ecosystem === 'pypi') where.push(sql`package_name LIKE 'pypi:%'`);
  else if (opts.ecosystem === 'docker') where.push(sql`package_name LIKE 'docker:%'`);
  else if (opts.ecosystem === 'npm') where.push(sql`package_name NOT LIKE 'pypi:%' AND package_name NOT LIKE 'docker:%'`);
  if (opts.noKnownCves) where.push(sql`checks @> '[{"id":"cve-scan","total":0,"status":"ok"}]'::jsonb`);
  if (opts.provenance) where.push(sql`checks @> '[{"id":"provenance","verified":true}]'::jsonb`);
  if (opts.liveProbed) where.push(sql`checks @> '[{"id":"live-probe","status":"ok"}]'::jsonb`);
  const filter = where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``;

  const downloads = sql`(SELECT (c->>'downloads7d')::bigint FROM jsonb_array_elements(checks) c WHERE c->>'id' = 'npm-metadata' LIMIT 1)`;
  const order =
    opts.sort === 'score' ? sql`ORDER BY score DESC, computed_at DESC`
    : opts.sort === 'downloads' ? sql`ORDER BY ${downloads} DESC NULLS LAST, computed_at DESC`
    : sql`ORDER BY computed_at DESC`;

  const registry = opts.withRegistry
    ? sql`, (SELECT w.registry_latest FROM certified_watch w WHERE w.package_name = newest.package_name) AS registry_latest`
    : sql``;
  const list = sql`
    SELECT newest.*${registry} FROM (${newest}) newest
    ${filter}
    ${order}
    LIMIT ${opts.limit} OFFSET ${opts.offset}
  `;
  const count = sql`SELECT COUNT(*) AS cnt FROM (${newest}) newest ${filter}`;
  return { list, count };
}
