/**
 * Foresight-L for paying workspaces. A workspace on a paid plan (or a Shield buyer) gets a tenant on
 * the hosted Foresight-L API with a plan matching its own, and an API key. The key is stored
 * encrypted so the dashboard can show it and the Shield app can fetch it; plan changes and lapses
 * are pushed to the API. Talks to the API's provisioning endpoints with FORESIGHT_ADMIN_TOKEN.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { rowsOf } from '@/lib/dashboard-shared';
import { ensureForesightSchema } from './schema';
import { recordFunnel } from '@/lib/growth/funnel';

export type ForesightPlan = 'free' | 'starter' | 'team' | 'business' | 'enterprise' | 'api_starter' | 'api_growth' | 'api_scale';

/**
 * Workspace tier → Foresight-L API plan. Developer Pro gets "starter": 5,000 decisions a month; Team
 * 250,000 (1,000,000 before 14 Dec 2026); the standalone API plans 20,000 / 250,000 / 2,000,000; Enterprise unlimited. Every paid plan can block (enforce mode). Free: none.
 */
export function foresightPlanFor(tier: string | null | undefined): ForesightPlan | null {
  switch ((tier ?? '').toLowerCase()) {
    case 'pro':
      return 'starter';
    case 'team':
      return 'team';
    case 'business':
      return 'business';
    case 'enterprise':
      return 'enterprise';
    default:
      return null;
  }
}

/** Plans whose decisions are verdicts only (the API never enforces them). None today: every paid plan may block. */
export const SHADOW_ONLY_PLANS: ReadonlySet<string> = new Set();

export const PLAN_QUOTA: Record<ForesightPlan | 'trial', number> = {
  free: 1_000,
  trial: 10_000,
  starter: 5_000,
  team: 250_000,
  business: 10_000_000,
  enterprise: 1_000_000_000_000,
  api_starter: 20_000,
  api_growth: 250_000,
  api_scale: 2_000_000,
};

/**
 * The free Foresight-L tier (from 24 Dec 2026): every mastyf.ai workspace, no card. Hard stops, no overage billing:
 * a call over a limit is refused before the model runs. Same values as foresight-api limits.py LIMITS["free"].
 */
export const FREE_LIMITS = {
  decisionsPerMonth: 1_000,
  tokensPerMonth: 500_000,
  tokensPerDecision: 4_000,
  batch: 4,
  requestsPerSecond: 1,
} as const;

/** The plan with the larger monthly allowance (a workspace can hold a licence and an API plan at once). */
export function betterForesightPlan(a: ForesightPlan | null, b: ForesightPlan | null): ForesightPlan | null {
  if (!a) return b;
  if (!b) return a;
  return PLAN_QUOTA[b] > PLAN_QUOTA[a] ? b : a;
}

export type ForesightEntitlement = { plan: ForesightPlan | null; paidUntil: Date | null };

/**
 * What an owner may use: the plan and the date it is paid through (null = no end date, e.g. an Enterprise contract).
 * A workspace gets the better of its licence's plan and any running standalone API plan. A Shield buyer without a
 * workspace ("customer:<id>") gets Developer Pro's allowance until their licence key's end date.
 */
export async function foresightEntitlement(ownerId: string): Promise<ForesightEntitlement> {
  if (ownerId.startsWith('customer:')) {
    const [e] = rowsOf<{ status: string; expires_at: string | Date | null }>(await getDb().execute(sql`
      SELECT status, expires_at FROM commercial_entitlements WHERE customer_id = ${ownerId.slice('customer:'.length)}
      ORDER BY expires_at DESC NULLS FIRST LIMIT 1`));
    const until = e?.expires_at ? new Date(e.expires_at) : null;
    const active = !!e && e.status === 'active' && (!until || until.getTime() > Date.now());
    return active ? { plan: 'starter', paidUntil: until } : { plan: null, paidUntil: null };
  }
  const { activeApiSubscription } = await import('./api-subscriptions');
  const { API_PLANS } = await import('@/lib/billing/foresight-api-plans');
  const [lic] = rowsOf<{ tier: string; expires_at: string | Date | null }>(await getDb().execute(sql`
    SELECT tier, expires_at FROM licenses WHERE org_id = ${ownerId} AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > NOW())
    ORDER BY activated_at DESC LIMIT 1`));
  const fromLicence = lic ? foresightPlanFor(String(lic.tier).toLowerCase()) : null;
  const sub = await activeApiSubscription(ownerId).catch(() => null);
  const fromApi = sub ? API_PLANS[sub.plan].tenantPlan : null;
  const plan = betterForesightPlan(fromLicence, fromApi);
  // Nothing paid for: the workspace keeps the free tier, with no end date (a lapsed paid plan falls back to it too).
  if (!plan) return { plan: 'free', paidUntil: null };
  const paidUntil = plan === fromApi && sub ? sub.expiresAt : lic?.expires_at ? new Date(lic.expires_at) : null;
  return { plan, paidUntil };
}

/** A workspace's Foresight-L plan: the better of its workspace licence's and any running standalone API plan. */
export async function foresightPlanForOrg(orgId: string): Promise<ForesightPlan | null> {
  return (await foresightEntitlement(orgId)).plan;
}

export function foresightApiUrl(env: NodeJS.ProcessEnv = process.env): string {
  return (env.FORESIGHT_API_URL?.trim() || 'https://api.mastyf.ai').replace(/\/+$/, '');
}

export function foresightConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.FORESIGHT_ADMIN_TOKEN?.trim().length ?? 0) >= 32 && Boolean(keySecret(env));
}

// ---- key encryption at rest (AES-256-GCM) ------------------------------------------------------

function keySecret(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const s = env.FORESIGHT_KEY_SECRET?.trim() || env.AUTH_SECRET?.trim();
  return s ? createHash('sha256').update(`foresight-key:${s}`).digest() : null;
}

export function sealKey(plain: string, env: NodeJS.ProcessEnv = process.env): string {
  const k = keySecret(env);
  if (!k) throw new Error('FORESIGHT_KEY_SECRET is not set');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${body.toString('base64url')}`;
}

export function openKey(sealed: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const k = keySecret(env);
  const [v, iv, tag, body] = sealed.split('.');
  if (!k || v !== 'v1' || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ---- the API's provisioning endpoints --------------------------------------------------------

type TenantView = {
  tenant: string; plan: string; quota: number; status: string; expires: number | null; key?: string;
  usage?: { month: string; used: number; quota: number; tokens_used?: number; limits?: Record<string, number>; last_30_days?: Record<string, number> };
};

export type AdminFetch = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; body: unknown }>;

export function adminFetch(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): AdminFetch {
  return async (path, init = {}) => {
    const res = await fetchImpl(`${foresightApiUrl(env)}${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { authorization: `Bearer ${env.FORESIGHT_ADMIN_TOKEN ?? ''}`, 'content-type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  };
}

// ---- accounts -------------------------------------------------------------------------------------

export type ForesightAccount = {
  ownerId: string;
  tenantId: string;
  plan: string;
  status: 'active' | 'suspended';
  keyPrefix: string | null;
  hasKey: boolean;
  updatedAt: string;
};

type Row = { owner_id: string; tenant_id: string; plan: string; status: string; key_enc: string | null; key_prefix: string | null; updated_at: string | Date };

const view = (r: Row): ForesightAccount => ({
  ownerId: r.owner_id,
  tenantId: r.tenant_id,
  plan: r.plan,
  status: r.status === 'suspended' ? 'suspended' : 'active',
  keyPrefix: r.key_prefix,
  hasKey: Boolean(r.key_enc),
  updatedAt: new Date(r.updated_at).toISOString(),
});

async function row(ownerId: string): Promise<Row | null> {
  await ensureForesightSchema();
  const [r] = rowsOf<Row>(await getDb().execute(sql`SELECT * FROM foresight_accounts WHERE owner_id = ${ownerId}`));
  return r ?? null;
}

export async function foresightAccount(ownerId: string): Promise<ForesightAccount | null> {
  const r = await row(ownerId);
  return r ? view(r) : null;
}

async function saveKey(ownerId: string, tenantId: string, plan: string, key: string): Promise<void> {
  await getDb().execute(sql`
    INSERT INTO foresight_accounts (owner_id, tenant_id, plan, status, key_enc, key_prefix)
    VALUES (${ownerId}, ${tenantId}, ${plan}, 'active', ${sealKey(key)}, ${key.slice(0, 10)})
    ON CONFLICT (owner_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, plan = EXCLUDED.plan, status = 'active',
      key_enc = EXCLUDED.key_enc, key_prefix = EXCLUDED.key_prefix, updated_at = NOW()
  `);
}

export type EnsureResult =
  | { ok: true; account: ForesightAccount; created: boolean }
  | { ok: false; reason: 'not-paid' | 'not-configured' | 'api-error'; detail?: string };

/**
 * Gives a paying owner its Foresight-L tenant and key, or brings an existing one in line with the
 * owner's tier (plan change; suspended when the plan lapses). Safe to call on every request.
 */
export async function ensureForesight(
  owner: { ownerId: string; tier: string; name: string; plan?: ForesightPlan | null; paidUntil?: Date | null },
  api: AdminFetch = adminFetch(),
): Promise<EnsureResult> {
  // `plan`, when given, already combines the workspace licence with any standalone API plan.
  const plan = owner.plan !== undefined ? owner.plan : foresightPlanFor(owner.tier);
  const existing = await row(owner.ownerId);
  if (!foresightConfigured()) return { ok: false, reason: 'not-configured' };

  if (!plan) {
    if (existing && existing.status !== 'suspended') {
      const r = await api(`/admin/v1/tenants/${encodeURIComponent(owner.ownerId)}`, { method: 'PATCH', body: { status: 'suspended' } });
      if (r.status === 200 || r.status === 404) {
        await getDb().execute(sql`UPDATE foresight_accounts SET status = 'suspended', updated_at = NOW() WHERE owner_id = ${owner.ownerId}`);
      }
    }
    return { ok: false, reason: 'not-paid' };
  }

  // The API stops a tenant GRACE_DAYS after this date, so a lapsed plan stops working even if nobody visits the site.
  const paid = owner.paidUntil === undefined ? {} : { paid_until: owner.paidUntil ? Math.floor(owner.paidUntil.getTime() / 1000) : 0 };

  if (existing && existing.key_enc && existing.plan === plan && existing.status === 'active') {
    if (owner.paidUntil !== undefined) {
      await api(`/admin/v1/tenants/${encodeURIComponent(owner.ownerId)}`, { method: 'PATCH', body: paid }).catch(() => null);
    }
    return { ok: true, account: view(existing), created: false };
  }

  if (existing) {
    const r = await api(`/admin/v1/tenants/${encodeURIComponent(owner.ownerId)}`, { method: 'PATCH', body: { plan, status: 'active', ...paid } });
    if (r.status === 200) {
      await getDb().execute(sql`UPDATE foresight_accounts SET plan = ${plan}, status = 'active', updated_at = NOW() WHERE owner_id = ${owner.ownerId}`);
      if (existing.key_enc) return { ok: true, account: view((await row(owner.ownerId))!), created: false };
      return rotateForesightKey(owner.ownerId, api);
    }
    if (r.status !== 404) return { ok: false, reason: 'api-error', detail: `PATCH ${r.status}` };
  }

  const r = await api('/admin/v1/tenants', { body: { external_id: owner.ownerId, name: owner.name.slice(0, 200) || owner.ownerId, plan, ...paid } });
  if (r.status !== 200) return { ok: false, reason: 'api-error', detail: `POST ${r.status}` };
  const t = r.body as TenantView;
  if (t.key) {
    await saveKey(owner.ownerId, t.tenant, plan, t.key);
  } else {
    // The API already had this workspace (an earlier attempt that lost its key): issue a fresh key.
    await getDb().execute(sql`
      INSERT INTO foresight_accounts (owner_id, tenant_id, plan, status) VALUES (${owner.ownerId}, ${t.tenant}, ${plan}, 'active')
      ON CONFLICT (owner_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, plan = EXCLUDED.plan, status = 'active', updated_at = NOW()
    `);
    const rotated = await rotateForesightKey(owner.ownerId, api);
    if (!rotated.ok) return rotated;
  }
  await recordFunnel({ subject: `owner:${owner.ownerId}`, stage: 'foresight_key', ownerId: owner.ownerId });
  return { ok: true, account: view((await row(owner.ownerId))!), created: true };
}

/** Revokes the owner's keys on the API and stores the new one. */
export async function rotateForesightKey(ownerId: string, api: AdminFetch = adminFetch()): Promise<EnsureResult> {
  const r = await api(`/admin/v1/tenants/${encodeURIComponent(ownerId)}/keys`, { method: 'POST', body: {} });
  if (r.status !== 200) return { ok: false, reason: 'api-error', detail: `rotate ${r.status}` };
  const t = r.body as TenantView;
  if (!t.key) return { ok: false, reason: 'api-error', detail: 'no key returned' };
  await saveKey(ownerId, t.tenant, t.plan, t.key);
  return { ok: true, account: view((await row(ownerId))!), created: false };
}

/** The stored key in clear, for its owner only. */
export async function revealForesightKey(ownerId: string): Promise<string | null> {
  const r = await row(ownerId);
  return r?.key_enc && r.status === 'active' ? openKey(r.key_enc) : null;
}

export async function foresightUsage(ownerId: string, api: AdminFetch = adminFetch()): Promise<TenantView['usage'] | null> {
  if (!foresightConfigured()) return null;
  try {
    const r = await api(`/admin/v1/tenants/${encodeURIComponent(ownerId)}`);
    return r.status === 200 ? ((r.body as TenantView).usage ?? null) : null;
  } catch {
    return null;
  }
}

/** After a payment (or any plan change) for a workspace: bring its Foresight-L tenant in line. Best effort. */
export async function syncForesightForOrg(orgId: string): Promise<void> {
  try {
    const { workspaceTier } = await import('@/lib/billing/workspace-tier');
    const tier = await workspaceTier(orgId);
    const { plan, paidUntil } = await foresightEntitlement(orgId);
    const [org] = rowsOf<{ name: string }>(await getDb().execute(sql`SELECT name FROM organizations WHERE id = ${orgId}`));
    const r = await ensureForesight({ ownerId: orgId, tier, name: org?.name ?? orgId, plan, paidUntil });
    if (!r.ok && r.reason === 'api-error') console.error(`[foresight] could not sync workspace: ${r.detail ?? ''}`);
  } catch (err) {
    console.error('[foresight] sync failed', String(err).slice(0, 200));
  }
}


/**
 * Daily safety sweep: bring every Foresight-L tenant in line with what its owner has paid for (plan, paid-through
 * date, or suspension), so a lapsed plan stops even if nobody visits the site. The website's own free shadow-verdict
 * tenant is left alone.
 */
/** Same value as SERVICE_OWNER in lib/growth/foresight-shadow.ts (not imported, to avoid an import cycle). */
export const SHADOW_SERVICE_OWNER = '__foresight_shadow_service__';

export async function sweepForesightAccounts(budgetMs = 240_000): Promise<{ checked: number; failed: number }> {
  await ensureForesightSchema();
  const started = Date.now();
  const owners = rowsOf<{ owner_id: string }>(await getDb().execute(sql`SELECT owner_id FROM foresight_accounts ORDER BY updated_at ASC`));
  let checked = 0, failed = 0;
  for (const { owner_id } of owners) {
    if (Date.now() - started > budgetMs) break;
    if (owner_id === SHADOW_SERVICE_OWNER) continue;   // the site's own free shadow-verdict tenant (plan "business")
    try {
      const { plan, paidUntil } = await foresightEntitlement(owner_id);
      const r = await ensureForesight({ ownerId: owner_id, tier: 'free', name: owner_id, plan, paidUntil });
      if (!r.ok && r.reason === 'api-error') failed++;
    } catch {
      failed++;
    }
    checked++;
  }
  return { checked, failed };
}
