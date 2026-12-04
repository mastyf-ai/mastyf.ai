/**
 * The Certified nightly job:
 *   1. Discover MCP servers from public catalogs (official MCP Registry, Docker Hub's mcp/ namespace,
 *      popular npm MCP packages) and add them to the watch list.
 *   2. Record the latest version each registry reports for every watched server, so the list reads
 *      it from the database instead of asking registries on every page view.
 *   3. Score servers whose newest score is for an older release, then newly discovered servers,
 *      within the time budget; queue the rest for the scan worker.
 */
import { randomUUID } from 'crypto';
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { ensureCertifiedSchema } from '@/lib/certified-schema';
import { getLatestVersions } from '@/lib/npm-latest';
import { parsePackageId } from '@/lib/package-ref';
import { InvalidPackageNameError, PackageNotFoundError, resolvePackageScore } from '@/lib/package-score-resolver';

type Discovered = { id: string; source: 'mcp-registry' | 'docker-mcp' | 'npm-search' };

const TIMEOUT_MS = 15_000;

/** A Postgres text[] literal from a JS array (drizzle expands bare arrays into a row, not an array). */
function textArray(values: string[]) {
  return sql`ARRAY[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::text[]`;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function state<T>(key: string): Promise<T | null> {
  const r = (await getDb().execute(sql`SELECT value FROM certified_state WHERE key = ${key}`)) as unknown as Array<{ value: T }>;
  return r[0]?.value ?? null;
}

async function setState(key: string, value: unknown): Promise<void> {
  await getDb().execute(sql`
    INSERT INTO certified_state (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `);
}

/** One run per 20 hours, so a repeated or spoofed trigger cannot multiply the work. */
export async function acquireNightlyLock(force = false): Promise<boolean> {
  const r = (await getDb().execute(sql`
    INSERT INTO certified_state (key, value, updated_at) VALUES ('nightly-lock', '{}'::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET updated_at = NOW()
    WHERE ${force} OR certified_state.updated_at < NOW() - INTERVAL '20 hours'
    RETURNING key
  `)) as unknown as unknown[];
  return r.length > 0;
}

// ── 1. Discovery ────────────────────────────────────────────────────────────

/** Registry package entry → our package id (Docker Hub images only; other OCI registries are not scored). */
export function idFromRegistryPackage(p: { registryType?: string; identifier?: string }): string | null {
  const ident = String(p.identifier ?? '').trim();
  if (!ident) return null;
  if (p.registryType === 'npm') return parsePackageId(ident)?.id ?? null;
  if (p.registryType === 'pypi') return parsePackageId(`pypi:${ident}`)?.id ?? null;
  if (p.registryType === 'oci') {
    const ref = ident.replace(/@sha256:[a-f0-9]+$/, '').replace(/:[^/:]+$/, '');
    if (/^[^/]+\.[^/]+\//.test(ref) && !/^(?:docker\.io|index\.docker\.io|registry-1\.docker\.io)\//.test(ref)) return null;
    return parsePackageId(`docker:${ref}`)?.id ?? null;
  }
  return null;
}

async function fromMcpRegistry(pages: number): Promise<Discovered[]> {
  type Page = {
    servers?: Array<{ server?: { packages?: Array<{ registryType?: string; identifier?: string }> }; _meta?: Record<string, { isLatest?: boolean }> }>;
    metadata?: { nextCursor?: string };
  };
  let cursor = await state<string>('mcp-registry-cursor');
  const out: Discovered[] = [];
  for (let i = 0; i < pages; i++) {
    const url = `https://registry.modelcontextprotocol.io/v0/servers?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const page = await getJson<Page>(url);
    if (!page) break;
    for (const entry of page.servers ?? []) {
      if (entry._meta?.['io.modelcontextprotocol.registry/official']?.isLatest === false) continue;
      for (const p of entry.server?.packages ?? []) {
        const id = idFromRegistryPackage(p);
        if (id) out.push({ id, source: 'mcp-registry' });
      }
    }
    cursor = page.metadata?.nextCursor ?? null;
    if (!cursor) break; // reached the end; start over next night (new versions are appended)
  }
  await setState('mcp-registry-cursor', cursor);
  return out;
}

async function fromDockerMcp(): Promise<Discovered[]> {
  const out: Discovered[] = [];
  for (let page = 1; page <= 1; page++) {
    const r = await getJson<{ results?: Array<{ name: string }>; next?: string | null }>(
      `https://hub.docker.com/v2/repositories/mcp/?page_size=100&page=${page}`,
    );
    for (const x of r?.results ?? []) {
      const id = parsePackageId(`docker:mcp/${x.name}`)?.id;
      if (id) out.push({ id, source: 'docker-mcp' });
    }
    if (!r?.next) break;
  }
  // Docker Hub stops anonymous paging after 100 results; Docker's catalog repository lists every
  // server in the mcp/ namespace (one directory per server). Names without a Docker Hub image are
  // dropped the first time scoring them fails.
  const catalog = await getJson<Array<{ name: string; type: string }>>(
    'https://api.github.com/repos/docker/mcp-registry/contents/servers?per_page=1000',
  );
  for (const dir of catalog ?? []) {
    if (dir.type !== 'dir') continue;
    const id = parsePackageId(`docker:mcp/${dir.name.toLowerCase()}`)?.id;
    if (id) out.push({ id, source: 'docker-mcp' });
  }
  return out;
}

async function fromNpmSearch(size: number): Promise<Discovered[]> {
  // Walk the most popular "mcp server" packages a slice at a time, wrapping around.
  const from = (await state<number>('npm-search-offset')) ?? 0;
  const r = await getJson<{ objects?: Array<{ package: { name: string } }>; total?: number }>(
    `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent('keywords:mcp')}&size=${size}&from=${from}&popularity=1.0&quality=0.0&maintenance=0.0`,
  );
  const next = r?.objects?.length && from + size < Math.min(r.total ?? 0, 10_000) ? from + size : 0;
  await setState('npm-search-offset', next);
  return (r?.objects ?? [])
    .map((o) => parsePackageId(o.package.name)?.id)
    .filter((id): id is string => Boolean(id))
    .map((id) => ({ id, source: 'npm-search' as const }));
}

async function addToWatch(found: Discovered[]): Promise<number> {
  const unique = new Map(found.map((f) => [f.id, f.source]));
  let added = 0;
  const entries = [...unique.entries()];
  for (let i = 0; i < entries.length; i += 200) {
    const chunk = entries.slice(i, i + 200);
    const r = (await getDb().execute(sql`
      INSERT INTO certified_watch (package_name, latest_version, checked_at, changed_at, scored, source)
      VALUES ${sql.join(chunk.map(([id, src]) => sql`(${id}, '', TIMESTAMPTZ 'epoch', NOW(), FALSE, ${src})`), sql`, `)}
      ON CONFLICT (package_name) DO NOTHING
      RETURNING package_name
    `)) as unknown as unknown[];
    added += r.length;
  }
  return added;
}

// ── 2. Registry versions ────────────────────────────────────────────────────

async function recordRegistryVersions(limit: number, deadline: number): Promise<{ checked: number; failed: number }> {
  const rows = (await getDb().execute(sql`
    SELECT package_name FROM certified_watch
    ORDER BY registry_checked_at ASC NULLS FIRST
    LIMIT ${limit}
  `)) as unknown as Array<{ package_name: string }>;
  let checked = 0;
  let failed = 0;
  for (let i = 0; i < rows.length && Date.now() < deadline; i += 120) {
    const names = rows.slice(i, i + 120).map((r) => r.package_name);
    const latest = await getLatestVersions(names, 12);
    const ok = names.filter((n) => latest.get(n));
    const missed = names.filter((n) => !latest.get(n));
    if (ok.length) {
      await getDb().execute(sql`
        UPDATE certified_watch w SET registry_latest = v.latest, registry_checked_at = NOW()
        FROM (SELECT unnest(${textArray(ok)}) AS pkg, unnest(${textArray(ok.map((n) => latest.get(n)!))}) AS latest) v
        WHERE w.package_name = v.pkg
      `);
    }
    if (missed.length) {
      // Unreachable or removed: check again later, keep the last known version.
      await getDb().execute(sql`UPDATE certified_watch SET registry_checked_at = NOW() WHERE package_name = ANY(${textArray(missed)})`);
    }
    checked += ok.length;
    failed += missed.length;
  }
  return { checked, failed };
}

// ── 3. Scoring ──────────────────────────────────────────────────────────────

async function toScore(limit: number): Promise<Array<{ pkg: string; reason: 'new-release' | 'discovered' }>> {
  const rows = (await getDb().execute(sql`
    SELECT package_name, scored FROM certified_watch
    WHERE (scored AND registry_latest IS NOT NULL AND registry_latest <> latest_version)
       OR NOT scored
    ORDER BY scored DESC,
             CASE source WHEN 'mcp-registry' THEN 0 WHEN 'docker-mcp' THEN 1 ELSE 2 END,
             changed_at ASC
    LIMIT ${limit}
  `)) as unknown as Array<{ package_name: string; scored: boolean }>;
  return rows.map((r) => ({ pkg: r.package_name, reason: r.scored ? 'new-release' : 'discovered' }));
}

async function scoreWithin(items: Array<{ pkg: string }>, deadline: number, concurrency: number) {
  let scored = 0;
  let notFound = 0;
  let failed = 0;
  const queue = [...items];
  const done = new Set<string>();
  async function worker() {
    for (let it = queue.shift(); it && Date.now() < deadline; it = queue.shift()) {
      try {
        await resolvePackageScore(it.pkg);
        scored++;
      } catch (err) {
        if (err instanceof PackageNotFoundError || err instanceof InvalidPackageNameError) {
          notFound++;
          await getDb().execute(sql`DELETE FROM certified_watch WHERE package_name = ${it.pkg} AND NOT scored`);
        } else failed++;
      }
      done.add(it.pkg);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { scored, notFound, failed, left: items.filter((i) => !done.has(i.pkg)).map((i) => i.pkg) };
}

async function queueForWorker(pkgs: string[]): Promise<number> {
  if (!pkgs.length) return 0;
  const r = (await getDb().execute(sql`
    INSERT INTO deep_scan_jobs (id, package_name, kind, status)
    VALUES ${sql.join(pkgs.map((p) => sql`(${randomUUID()}, ${p}, 'rescore', 'pending')`), sql`, `)}
    ON CONFLICT DO NOTHING
    RETURNING id
  `)) as unknown as unknown[];
  return r.length;
}

export type NightlyReport = {
  ran: boolean;
  reason?: string;
  discovered?: { found: number; added: number };
  versions?: { checked: number; failed: number };
  scoring?: { candidates: number; scored: number; notFound: number; failed: number; queued: number };
  ms: number;
};

export async function runNightly(opts: { budgetMs: number; force?: boolean }): Promise<NightlyReport> {
  const started = Date.now();
  const deadline = started + opts.budgetMs;
  if (!(await ensureCertifiedSchema())) return { ran: false, reason: 'schema_unavailable', ms: Date.now() - started };
  if (!(await acquireNightlyLock(Boolean(opts.force)))) return { ran: false, reason: 'already_ran_recently', ms: Date.now() - started };

  // Everything already scored is watched, including scores from before the watch list existed.
  await getDb().execute(sql`
    INSERT INTO certified_watch (package_name, latest_version, checked_at, changed_at, scored, source)
    SELECT DISTINCT ON (package_name) package_name, version, TIMESTAMPTZ 'epoch', computed_at, TRUE, 'lookup'
    FROM package_score_cache ORDER BY package_name, computed_at DESC
    ON CONFLICT (package_name) DO NOTHING
  `);

  const found = [
    ...(await fromMcpRegistry(15)),
    ...(await fromDockerMcp()),
    ...(await fromNpmSearch(250)),
  ];
  const added = await addToWatch(found);

  const versions = await recordRegistryVersions(3000, started + Math.min(opts.budgetMs * 0.45, 120_000));

  const candidates = await toScore(1500);
  // Stop starting new servers well before the end: one container image can take a minute to score,
  // and the function must answer before Vercel's 300 s limit. The rest go to the scan worker.
  const result = await scoreWithin(candidates, deadline - 75_000, 4);
  const queued = await queueForWorker(result.left.slice(0, 1000));

  return {
    ran: true,
    discovered: { found: found.length, added },
    versions,
    scoring: { candidates: candidates.length, scored: result.scored, notFound: result.notFound, failed: result.failed, queued },
    ms: Date.now() - started,
  };
}
