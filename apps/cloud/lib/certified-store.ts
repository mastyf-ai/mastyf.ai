/**
 * Storage for Certified v2: live probe results, release history and alerts, maintainer disputes,
 * subscriptions and the nightly watch list. Every function degrades to a no-op/empty result when
 * the database is unavailable, so score pages still render.
 */
import { randomBytes, randomUUID } from 'crypto';
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { emailConfigured, sendEmail } from '@/lib/email';
import { diffReleases, type ReleaseDiff } from '@/lib/release-diff';
import { resolveSiteUrl } from '@/lib/site-url';

type Row = Record<string, unknown>;

async function rows<T = Row>(q: ReturnType<typeof sql>): Promise<T[]> {
  try {
    return (await getDb().execute(q)) as unknown as T[];
  } catch {
    return [];
  }
}

async function exec(q: ReturnType<typeof sql>): Promise<boolean> {
  try {
    await getDb().execute(q);
    return true;
  } catch {
    return false;
  }
}

// ── Live probes ─────────────────────────────────────────────────────────────

export async function getLiveProbe(pkg: string, version: string): Promise<Record<string, unknown> | null> {
  const r = await rows<{ result: Record<string, unknown>; ran_at: string }>(sql`
    SELECT result, ran_at FROM package_live_probes WHERE package_name = ${pkg} AND version = ${version}
  `);
  return r[0] ? { ...r[0].result, ranAt: new Date(String(r[0].ran_at)).toISOString() } : null;
}

export async function saveLiveProbe(pkg: string, version: string, result: Record<string, unknown> & { status: string }): Promise<boolean> {
  return exec(sql`
    INSERT INTO package_live_probes (package_name, version, status, result, ran_at)
    VALUES (${pkg}, ${version}, ${result.status}, ${JSON.stringify(result)}::jsonb, NOW())
    ON CONFLICT (package_name, version) DO UPDATE SET status = EXCLUDED.status, result = EXCLUDED.result, ran_at = NOW()
  `);
}

/** Queue a live sandbox probe of one release for the scan worker (idempotent while pending). */
export async function enqueueLiveProbe(pkg: string, version: string): Promise<boolean> {
  return exec(sql`
    INSERT INTO deep_scan_jobs (id, package_name, version, kind, status)
    VALUES (${randomUUID()}, ${pkg}, ${version}, 'live-probe', 'pending')
    ON CONFLICT DO NOTHING
  `);
}

// ── Disputes ────────────────────────────────────────────────────────────────

export type PublicDispute = {
  id: string;
  version: string;
  findingKey: string;
  findingTitle: string;
  reason: string;
  maintainerVerified: boolean;
  status: 'open' | 'upheld' | 'rejected';
  reviewerNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

/** Disputes as shown publicly (reporter identity is never exposed). */
export async function listDisputes(pkg: string): Promise<PublicDispute[]> {
  const r = await rows(sql`
    SELECT id, version, finding_key, finding_title, reason, maintainer_verified, status, reviewer_note, created_at, resolved_at
    FROM finding_disputes WHERE package_name = ${pkg} ORDER BY created_at DESC LIMIT 100
  `);
  return r.map((d) => ({
    id: String(d.id),
    version: String(d.version),
    findingKey: String(d.finding_key),
    findingTitle: String(d.finding_title),
    reason: String(d.reason),
    maintainerVerified: Boolean(d.maintainer_verified),
    status: d.status as PublicDispute['status'],
    reviewerNote: d.reviewer_note ? String(d.reviewer_note) : null,
    createdAt: new Date(String(d.created_at)).toISOString(),
    resolvedAt: d.resolved_at ? new Date(String(d.resolved_at)).toISOString() : null,
  }));
}

/** Finding keys removed from the score for this release by an upheld dispute. */
export async function upheldDisputeKeys(pkg: string, version: string): Promise<string[]> {
  const r = await rows<{ finding_key: string }>(sql`
    SELECT DISTINCT finding_key FROM finding_disputes
    WHERE package_name = ${pkg} AND version = ${version} AND status = 'upheld'
  `);
  return r.map((x) => x.finding_key);
}

export async function createDispute(input: {
  pkg: string;
  version: string;
  findingKey: string;
  findingTitle: string;
  reason: string;
  userId: string;
  email: string;
  maintainerVerified: boolean;
}): Promise<{ id: string } | null> {
  const id = randomUUID();
  const ok = await exec(sql`
    INSERT INTO finding_disputes (id, package_name, version, finding_key, finding_title, reason, reporter_user_id, reporter_email, maintainer_verified)
    VALUES (${id}, ${input.pkg}, ${input.version}, ${input.findingKey}, ${input.findingTitle}, ${input.reason}, ${input.userId}, ${input.email}, ${input.maintainerVerified})
    ON CONFLICT (package_name, version, finding_key, reporter_user_id) DO UPDATE SET reason = EXCLUDED.reason
  `);
  return ok ? { id } : null;
}

export async function resolveDispute(id: string, status: 'upheld' | 'rejected', note: string): Promise<{ pkg: string; version: string } | null> {
  const r = await rows<{ package_name: string; version: string }>(sql`
    UPDATE finding_disputes SET status = ${status}, reviewer_note = ${note}, resolved_at = NOW()
    WHERE id = ${id} RETURNING package_name, version
  `);
  return r[0] ? { pkg: r[0].package_name, version: r[0].version } : null;
}

// ── History ─────────────────────────────────────────────────────────────────

export type HistoryPoint = { version: string; score: number; grade: string; scanTier: string; computedAt: string };

/** One point per release (its newest score), oldest first. */
export async function getHistory(pkg: string, limit = 30): Promise<HistoryPoint[]> {
  const r = await rows(sql`
    SELECT * FROM (
      SELECT DISTINCT ON (version) version, score, grade, scan_tier, computed_at
      FROM package_score_cache WHERE package_name = ${pkg}
      ORDER BY version, computed_at DESC
    ) v ORDER BY computed_at DESC LIMIT ${limit}
  `);
  return r
    .map((x) => ({
      version: String(x.version),
      score: Number(x.score),
      grade: String(x.grade),
      scanTier: String(x.scan_tier),
      computedAt: new Date(String(x.computed_at)).toISOString(),
    }))
    .reverse();
}

export type ReleaseEvent = {
  fromVersion: string;
  toVersion: string;
  fromScore: number | null;
  toScore: number | null;
  diff: ReleaseDiff;
  worsened: boolean;
  createdAt: string;
};

export async function latestReleaseEvent(pkg: string, toVersion: string): Promise<ReleaseEvent | null> {
  const r = await rows(sql`
    SELECT from_version, to_version, from_score, to_score, diff, worsened, created_at
    FROM certified_release_events WHERE package_name = ${pkg} AND to_version = ${toVersion}
    ORDER BY created_at DESC LIMIT 1
  `);
  const e = r[0];
  return e
    ? {
        fromVersion: String(e.from_version),
        toVersion: String(e.to_version),
        fromScore: e.from_score === null ? null : Number(e.from_score),
        toScore: e.to_score === null ? null : Number(e.to_score),
        diff: e.diff as ReleaseDiff,
        worsened: Boolean(e.worsened),
        createdAt: new Date(String(e.created_at)).toISOString(),
      }
    : null;
}

/**
 * Called after a release is scored. Updates the watch list; if a previous release was scored,
 * records what changed, emails confirmed subscribers when it got worse, and queues a live probe.
 */
export async function onReleaseScored(pkg: string, version: string, score: number, checks: unknown[]): Promise<void> {
  await exec(sql`
    INSERT INTO certified_watch (package_name, latest_version, checked_at, changed_at)
    VALUES (${pkg}, ${version}, NOW(), NOW())
    ON CONFLICT (package_name) DO UPDATE SET
      changed_at = CASE WHEN certified_watch.latest_version = EXCLUDED.latest_version THEN certified_watch.changed_at ELSE NOW() END,
      latest_version = EXCLUDED.latest_version,
      checked_at = NOW()
  `);
  const live = await getLiveProbe(pkg, version);
  if (!live) await enqueueLiveProbe(pkg, version);

  const prev = (await rows(sql`
    SELECT version, score, checks FROM package_score_cache
    WHERE package_name = ${pkg} AND version <> ${version}
    ORDER BY computed_at DESC LIMIT 1
  `))[0];
  if (!prev) return;
  const diff = diffReleases(
    { version: String(prev.version), score: Number(prev.score), checks: prev.checks },
    { version, score, checks },
  );
  const inserted = await rows<{ id: string }>(sql`
    INSERT INTO certified_release_events (package_name, from_version, to_version, from_score, to_score, diff, worsened)
    VALUES (${pkg}, ${String(prev.version)}, ${version}, ${Number(prev.score)}, ${score}, ${JSON.stringify(diff)}::jsonb, ${diff.worsened})
    ON CONFLICT (package_name, from_version, to_version) DO NOTHING
    RETURNING id
  `);
  if (inserted[0] && diff.worsened) await notifySubscribers(pkg, diff, score);
}

// ── Subscriptions ───────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function validEmail(email: string): boolean {
  return EMAIL_RE.test(email) && email.length <= 254;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export async function subscribe(pkg: string, email: string): Promise<'sent' | 'email-unavailable' | 'error'> {
  if (!emailConfigured()) return 'email-unavailable';
  const token = randomBytes(24).toString('base64url');
  const r = await rows<{ token: string; confirmed: boolean }>(sql`
    INSERT INTO certified_subscriptions (id, package_name, email, token)
    VALUES (${randomUUID()}, ${pkg}, ${email.toLowerCase()}, ${token})
    ON CONFLICT (package_name, email) DO UPDATE SET email = EXCLUDED.email
    RETURNING token, confirmed
  `);
  if (!r[0]) return 'error';
  const site = resolveSiteUrl();
  const confirmUrl = `${site}/api/v1/certified/subscribe/confirm?token=${encodeURIComponent(r[0].token)}`;
  const page = `${site}/certified/${encodeURIComponent(pkg)}`;
  const ok = await sendEmail({
    to: email,
    subject: `Confirm alerts for ${pkg}`,
    text: `Confirm that you want an email when a new release of ${pkg} scores worse on Mastyf Trust:\n${confirmUrl}\n\nScore page: ${page}\nIf you did not ask for this, ignore this email.`,
    html: `<p>Confirm that you want an email when a new release of <b>${escapeHtml(pkg)}</b> scores worse on Mastyf Trust.</p><p><a href="${confirmUrl}">Confirm alerts</a></p><p><a href="${page}">Score page</a>. If you did not ask for this, ignore this email.</p>`,
  });
  return ok ? 'sent' : 'error';
}

export async function confirmSubscription(token: string): Promise<string | null> {
  const r = await rows<{ package_name: string }>(sql`
    UPDATE certified_subscriptions SET confirmed = TRUE, confirmed_at = NOW()
    WHERE token = ${token} RETURNING package_name
  `);
  return r[0]?.package_name ?? null;
}

export async function unsubscribe(token: string): Promise<string | null> {
  const r = await rows<{ package_name: string }>(sql`
    DELETE FROM certified_subscriptions WHERE token = ${token} RETURNING package_name
  `);
  return r[0]?.package_name ?? null;
}

async function notifySubscribers(pkg: string, diff: ReleaseDiff, score: number): Promise<void> {
  if (!emailConfigured()) return;
  const subs = await rows<{ email: string; token: string }>(sql`
    SELECT email, token FROM certified_subscriptions WHERE package_name = ${pkg} AND confirmed
  `);
  const site = resolveSiteUrl();
  const page = `${site}/certified/${encodeURIComponent(pkg)}`;
  for (const s of subs) {
    const unsub = `${site}/api/v1/certified/subscribe/unsubscribe?token=${encodeURIComponent(s.token)}`;
    const lines = diff.reasons.map((r) => `- ${r}`).join('\n');
    await sendEmail({
      to: s.email,
      subject: `${pkg} ${diff.toVersion}: the new release scores worse`,
      text: `${pkg} ${diff.fromVersion} → ${diff.toVersion} (score now ${score}/100)\n\n${lines}\n\nDetails: ${page}\nStop these emails: ${unsub}`,
      html: `<p><b>${escapeHtml(pkg)}</b> ${escapeHtml(diff.fromVersion)} → ${escapeHtml(diff.toVersion)} (score now ${score}/100)</p><ul>${diff.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul><p><a href="${page}">See what changed</a> · <a href="${unsub}">Stop these emails</a></p>`,
    });
  }
  await exec(sql`
    UPDATE certified_release_events SET notified_at = NOW()
    WHERE package_name = ${pkg} AND to_version = ${diff.toVersion} AND from_version = ${diff.fromVersion}
  `);
}

// ── Nightly watch ───────────────────────────────────────────────────────────

/** Packages least recently checked for a new release. */
export async function packagesToCheck(limit: number): Promise<Array<{ pkg: string; latest: string }>> {
  // Every scored package is watched, including ones scored before the watch list existed.
  await exec(sql`
    INSERT INTO certified_watch (package_name, latest_version, checked_at, changed_at)
    SELECT DISTINCT ON (package_name) package_name, version, TIMESTAMPTZ 'epoch', computed_at
    FROM package_score_cache ORDER BY package_name, computed_at DESC
    ON CONFLICT (package_name) DO NOTHING
  `);
  const r = await rows<{ package_name: string; latest_version: string }>(sql`
    SELECT package_name, latest_version FROM certified_watch ORDER BY checked_at ASC LIMIT ${limit}
  `);
  return r.map((x) => ({ pkg: x.package_name, latest: x.latest_version }));
}

export async function markChecked(pkg: string): Promise<void> {
  await exec(sql`UPDATE certified_watch SET checked_at = NOW() WHERE package_name = ${pkg}`);
}
