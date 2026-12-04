/**
 * Scan worker: runs queued Certified jobs from deep_scan_jobs.
 *
 *   kind = 'live-probe'  run the MCP server release in the live sandbox (lib/probe/live-probe.mjs),
 *                        store the result, then re-score the release with it
 *   kind = 'rescore'     re-score a package with fresh data (the "Re-scan with fresh data" button)
 *
 * The live probe installs and runs third-party code. Run this only on a disposable machine: the
 * GitHub Actions job in .github/workflows/certified-live-probe.yml does exactly that, nightly.
 *
 *   DATABASE_URL=... npx tsx scripts/scan-worker.ts            # poll forever
 *   DATABASE_URL=... npx tsx scripts/scan-worker.ts --drain    # run until the queue is empty or the time budget ends
 *
 * Needs node + npm (npm servers), uv (PyPI servers) and docker (Docker Hub servers) on PATH.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '../lib/db';
import { liveProbe } from '../lib/probe/live-probe.mjs';
import { saveLiveProbe } from '../lib/certified-store';
import { getLatestVersion } from '../lib/npm-latest';
import { parsePackageId } from '../lib/package-ref';
import { InvalidPackageNameError, PackageNotFoundError, resolvePackageScore } from '../lib/package-score-resolver';

const drain = process.argv.includes('--drain');
const budgetMs = Number(process.env.SCAN_WORKER_BUDGET_MS ?? 50 * 60 * 1000);
const pollMs = Number(process.env.SCAN_WORKER_POLL_MS ?? 3000);
const started = Date.now();

type Job = { id: string; package_name: string; version: string | null; kind: string };

async function claim(): Promise<Job | null> {
  const rows = (await getDb().execute(sql`
    UPDATE deep_scan_jobs SET status = 'running', started_at = NOW(), updated_at = NOW()
    WHERE id = (
      SELECT id FROM deep_scan_jobs WHERE status = 'pending'
      ORDER BY CASE kind WHEN 'rescore' THEN 0 ELSE 1 END, created_at ASC
      FOR UPDATE SKIP LOCKED LIMIT 1
    )
    RETURNING id, package_name, version, kind
  `)) as unknown as Job[];
  return rows[0] ?? null;
}

async function finish(id: string, ok: boolean, payload: unknown) {
  await getDb().execute(ok
    ? sql`UPDATE deep_scan_jobs SET status = 'done', result_json = ${JSON.stringify(payload)}::jsonb, error = NULL, completed_at = NOW(), updated_at = NOW() WHERE id = ${id}`
    : sql`UPDATE deep_scan_jobs SET status = 'failed', error = ${String(payload).slice(0, 500)}, completed_at = NOW(), updated_at = NOW() WHERE id = ${id}`);
}

async function run(job: Job) {
  const ref = parsePackageId(job.package_name);
  if (!ref) throw new Error('invalid_package_name');
  if (job.kind === 'live-probe') {
    const latest = await getLatestVersion(ref.id);
    // A newer release supersedes the queued one; probe what people install today.
    const version = latest ?? job.version;
    if (!version) throw new Error('no_version');
    const result = await liveProbe({ ecosystem: ref.ecosystem, name: ref.name, version });
    await saveLiveProbe(ref.id, version, result);
    const scored = await resolvePackageScore(ref.id, { forceRefresh: true });
    return { probe: result.status, reason: result.reason ?? null, tools: result.tools?.length ?? 0, findings: result.behaviour?.findings?.length ?? 0, score: scored.score, version };
  }
  let scored;
  try {
    scored = await resolvePackageScore(ref.id, { forceRefresh: true });
  } catch (err) {
    // A discovered name that is not a real package: stop watching it.
    if (err instanceof PackageNotFoundError || err instanceof InvalidPackageNameError) {
      await getDb().execute(sql`DELETE FROM certified_watch WHERE package_name = ${ref.id} AND NOT scored`);
    }
    throw err;
  }
  return { ok: true, packageName: scored.packageName, version: scored.version, score: scored.score, scanTier: scored.scanTier, computedAt: scored.computedAt };
}

async function main() {
  console.log(`[scan-worker] started (${drain ? 'drain' : 'poll'} mode)`);
  for (;;) {
    if (Date.now() - started > budgetMs) break;
    const job = await claim();
    if (!job) {
      if (drain) break;
      await new Promise((r) => setTimeout(r, pollMs));
      continue;
    }
    const t0 = Date.now();
    try {
      const out = await run(job);
      await finish(job.id, true, out);
      console.log(`[scan-worker] ${job.kind} ${job.package_name}: ${JSON.stringify(out)} (${Date.now() - t0}ms)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await finish(job.id, false, msg);
      console.error(`[scan-worker] ${job.kind} ${job.package_name} failed: ${msg}`);
    }
  }
  console.log('[scan-worker] done');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
