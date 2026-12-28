/**
 * The welcome series: email 1 goes out when a new account signs in for the first time, emails 2 and 3 are
 * sent by the daily cron (/api/v1/cron/welcome-drip) on day 2 and day 6.
 *
 * - Exactly once per person: a row in welcome_emails is claimed with INSERT ... ON CONFLICT DO NOTHING and
 *   each later step with a conditional UPDATE, so retries and parallel cron runs never send twice.
 * - Only new accounts: someone whose users row is older than NEW_ACCOUNT_WINDOW_MS is never enrolled, so
 *   shipping this does not email every existing user on their next sign-in.
 * - One-click opt out: every email carries a signed link (and List-Unsubscribe headers).
 * - Never blocks sign-in: every failure is swallowed and logged without the address.
 */
import { sql } from 'drizzle-orm';
import { cloudDbAvailable, getDb } from '../db';
import { emailConfigured, sendEmail } from '../email';
import { WELCOME_DAY, welcomeEmail, type WelcomeStep } from './emails';

const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.mastyf.ai').replace(/\/$/, '');
const NEW_ACCOUNT_WINDOW_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Placeholder addresses Auth.js users get when the provider shares no email (lib/ensure-auth-user.ts). */
const PLACEHOLDER = /@oauth\.mastyf\.ai\.local$/i;

export const WELCOME_TABLE_SQL = `CREATE TABLE IF NOT EXISTS welcome_emails (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  step_sent INTEGER NOT NULL DEFAULT 0,
  next_at TIMESTAMPTZ,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;
export const WELCOME_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_welcome_emails_due ON welcome_emails (next_at) WHERE NOT opted_out AND next_at IS NOT NULL`;

let ready: Promise<boolean> | null = null;
/** Creates the table on first use (production applies migrations by hand; see lib/certified-schema.ts). */
export function ensureWelcomeTable(): Promise<boolean> {
  if (!ready) {
    ready = (async () => {
      try {
        await getDb().execute(sql.raw(WELCOME_TABLE_SQL));
        await getDb().execute(sql.raw(WELCOME_INDEX_SQL));
        await getDb().execute(sql`
          INSERT INTO _cloud_migrations (name) VALUES ('029_welcome_emails.sql') ON CONFLICT DO NOTHING
        `).catch(() => undefined);
        return true;
      } catch {
        ready = null;
        return false;
      }
    })();
  }
  return ready;
}

// ---------- signed unsubscribe links (Web Crypto: runs on Node and the edge) ----------

function unsubscribeSecret(): string {
  return (
    process.env.WELCOME_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    (process.env.NODE_ENV !== 'production' ? 'mastyf-local-welcome-unsubscribe' : '')
  );
}

function b64url(bytes: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function unsubscribeToken(userId: string, secret = unsubscribeSecret()): Promise<string> {
  if (!secret) throw new Error('no secret for unsubscribe links');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`welcome-unsubscribe:${userId}`));
  return b64url(mac).slice(0, 32);
}

export async function verifyUnsubscribeToken(userId: string, token: string, secret = unsubscribeSecret()): Promise<boolean> {
  if (!userId || !token || !secret) return false;
  const want = await unsubscribeToken(userId, secret);
  if (want.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

export async function unsubscribeUrl(userId: string): Promise<string> {
  const t = await unsubscribeToken(userId);
  return `${SITE_URL}/api/v1/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${t}`;
}

// ---------- sending ----------

async function send(step: WelcomeStep, row: { userId: string; email: string; name: string | null }): Promise<boolean> {
  const unsub = await unsubscribeUrl(row.userId);
  const mail = welcomeEmail(step, { to: row.email, name: row.name, siteUrl: SITE_URL, unsubscribeUrl: unsub });
  return sendEmail({
    ...mail,
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });
}

function nextAt(createdAt: Date, step: WelcomeStep): Date | null {
  const following = (step + 1) as WelcomeStep;
  if (!(following in WELCOME_DAY)) return null;
  return new Date(createdAt.getTime() + WELCOME_DAY[following] * DAY_MS);
}

/**
 * Called from the sign-in callback. Enrols the account in the series and sends email 1, if this is a new
 * account with a real address that has never been enrolled. Safe to call on every sign-in.
 */
export async function startWelcome(user: { id: string; email?: string | null; name?: string | null }): Promise<void> {
  try {
    const email = user.email?.trim().toLowerCase();
    if (!user.id || !email || PLACEHOLDER.test(email) || !cloudDbAvailable() || !emailConfigured()) return;
    if (!(await ensureWelcomeTable())) return;

    const found = (await getDb().execute(sql`
      SELECT created_at FROM users WHERE id = ${user.id}
    `)) as unknown as Array<{ created_at: Date | string }>;
    const createdAt = found[0] ? new Date(found[0].created_at) : null;
    if (!createdAt || Date.now() - createdAt.getTime() > NEW_ACCOUNT_WINDOW_MS) return;

    const claimed = (await getDb().execute(sql`
      INSERT INTO welcome_emails (user_id, email, step_sent, next_at)
      SELECT ${user.id}, ${email}, 0, NULL
      WHERE NOT EXISTS (SELECT 1 FROM welcome_emails WHERE email = ${email})
      ON CONFLICT (user_id) DO NOTHING
      RETURNING user_id
    `)) as unknown as Array<{ user_id: string }>;
    if (!claimed.length) return;

    const ok = await send(1, { userId: user.id, email, name: user.name ?? null });
    if (ok) {
      await getDb().execute(sql`
        UPDATE welcome_emails SET step_sent = 1, next_at = ${nextAt(createdAt, 1)}, updated_at = NOW() WHERE user_id = ${user.id}
      `);
    } else {
      // The next daily cron run retries email 1.
      await getDb().execute(sql`UPDATE welcome_emails SET next_at = NOW(), updated_at = NOW() WHERE user_id = ${user.id}`);
    }
  } catch {
    console.error('[welcome] could not start the welcome series');
  }
}

/** The daily job: sends every due step (retrying a failed email 1 too). Returns counts only. */
export async function runWelcomeDrip(budgetMs = 240_000): Promise<{ due: number; sent: number; failed: number }> {
  const out = { due: 0, sent: 0, failed: 0 };
  if (!cloudDbAvailable() || !emailConfigured() || !(await ensureWelcomeTable())) return out;
  const started = Date.now();
  const due = (await getDb().execute(sql`
    SELECT w.user_id, w.email, w.step_sent, u.name, u.created_at
    FROM welcome_emails w JOIN users u ON u.id = w.user_id
    WHERE NOT w.opted_out AND w.next_at IS NOT NULL AND w.next_at <= NOW() AND w.step_sent < 3
    ORDER BY w.next_at
    LIMIT 500
  `)) as unknown as Array<{ user_id: string; email: string; step_sent: number; name: string | null; created_at: Date | string }>;
  out.due = due.length;

  for (const r of due) {
    if (Date.now() - started > budgetMs) break;
    const step = (r.step_sent + 1) as WelcomeStep;
    const createdAt = new Date(r.created_at);
    // Claim the step first so a parallel run cannot send it too.
    const claimed = (await getDb().execute(sql`
      UPDATE welcome_emails SET step_sent = ${step}, next_at = ${nextAt(createdAt, step)}, updated_at = NOW()
      WHERE user_id = ${r.user_id} AND step_sent = ${r.step_sent} AND NOT opted_out
      RETURNING user_id
    `)) as unknown as Array<{ user_id: string }>;
    if (!claimed.length) continue;

    const ok = await send(step, { userId: r.user_id, email: r.email, name: r.name });
    if (ok) out.sent++;
    else {
      out.failed++;
      // Give the step back for tomorrow's run.
      await getDb().execute(sql`
        UPDATE welcome_emails SET step_sent = ${r.step_sent}, next_at = NOW() + INTERVAL '1 day', updated_at = NOW()
        WHERE user_id = ${r.user_id} AND step_sent = ${step}
      `);
    }
  }
  return out;
}

export async function optOutOfWelcome(userId: string): Promise<boolean> {
  if (!cloudDbAvailable() || !(await ensureWelcomeTable())) return false;
  await getDb().execute(sql`
    UPDATE welcome_emails SET opted_out = TRUE, next_at = NULL, updated_at = NOW() WHERE user_id = ${userId}
  `);
  return true;
}
