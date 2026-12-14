/**
 * Standalone Foresight-L API subscriptions (db/migrations/028; a test keeps them identical), created on first use.
 * A workspace's Foresight-L plan is the better of what its workspace licence includes and any active API plan.
 */
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { statements } from '@/lib/certified-schema';
import { API_PLANS, type ApiPlanId } from '@/lib/billing/foresight-api-plans';
import { PERIOD_DAYS, type BillingPeriod } from '@/lib/billing/plans';

export const FORESIGHT_API_MIGRATION = { name: '028_foresight_api.sql', sql: "-- Standalone Foresight-L API subscriptions: a workspace that bought an API plan, until when. Separate from\n-- licenses so an API-only buyer never gets Shield seats or devices.\n\nCREATE TABLE IF NOT EXISTS foresight_api_subscriptions (\n  org_id TEXT PRIMARY KEY,\n  plan TEXT NOT NULL,\n  expires_at TIMESTAMPTZ NOT NULL,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n" };

let ready: Promise<boolean> | null = null;

export function ensureApiSubscriptionSchema(): Promise<boolean> {
  if (!ready) {
    ready = (async () => {
      const db = getDb();
      for (const stmt of statements(FORESIGHT_API_MIGRATION.sql)) await db.execute(sql.raw(stmt));
      try {
        await db.execute(sql`CREATE TABLE IF NOT EXISTS _cloud_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await db.execute(sql`INSERT INTO _cloud_migrations (name) VALUES (${FORESIGHT_API_MIGRATION.name}) ON CONFLICT (name) DO NOTHING`);
      } catch {
        /* bookkeeping only */
      }
      return true;
    })().catch((err) => {
      console.error('[foresight-api-schema]', String(err).slice(0, 200));
      ready = null;
      return false;
    });
  }
  return ready;
}

export type ApiSubscription = { plan: ApiPlanId; expiresAt: Date };

/** The workspace's API subscription if it is still running. */
export async function activeApiSubscription(orgId: string, now = new Date()): Promise<ApiSubscription | null> {
  await ensureApiSubscriptionSchema();
  const [r] = rowsOf<{ plan: string; expires_at: string | Date }>(
    await getDb().execute(sql`SELECT plan, expires_at FROM foresight_api_subscriptions WHERE org_id = ${orgId}`),
  );
  if (!r || !(r.plan in API_PLANS)) return null;
  const expiresAt = new Date(r.expires_at);
  return expiresAt.getTime() > now.getTime() ? { plan: r.plan as ApiPlanId, expiresAt } : null;
}

/** Paying again for the same running plan adds a period after it; a different plan starts now. Returns the new end. */
export function nextApiPeriodEnd(current: ApiSubscription | null, plan: ApiPlanId, period: BillingPeriod, now = new Date()): Date {
  const renewing = current?.plan === plan && current.expiresAt.getTime() > now.getTime();
  const start = renewing ? current!.expiresAt.getTime() : now.getTime();
  return new Date(start + PERIOD_DAYS[period] * 24 * 60 * 60 * 1000);
}

type Tx = Pick<ReturnType<typeof getDb>, 'execute'>;

/** Called inside the payment transaction once the money is in. */
export async function grantApiSubscription(tx: Tx, orgId: string, plan: ApiPlanId, period: BillingPeriod, now = new Date()): Promise<Date> {
  await ensureApiSubscriptionSchema();
  const [r] = rowsOf<{ plan: string; expires_at: string | Date }>(
    await tx.execute(sql`SELECT plan, expires_at FROM foresight_api_subscriptions WHERE org_id = ${orgId} FOR UPDATE`),
  );
  const current = r && r.plan in API_PLANS ? { plan: r.plan as ApiPlanId, expiresAt: new Date(r.expires_at) } : null;
  const expiresAt = nextApiPeriodEnd(current, plan, period, now);
  await tx.execute(sql`
    INSERT INTO foresight_api_subscriptions (org_id, plan, expires_at) VALUES (${orgId}, ${plan}, ${expiresAt})
    ON CONFLICT (org_id) DO UPDATE SET plan = EXCLUDED.plan, expires_at = EXCLUDED.expires_at, updated_at = NOW()
  `);
  return expiresAt;
}
