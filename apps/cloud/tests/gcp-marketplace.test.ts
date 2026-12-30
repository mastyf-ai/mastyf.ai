import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

// ---- auth, org and DB stand-ins -------------------------------------------------------
const authMock = vi.fn();
vi.mock('@/lib/auth', () => ({ auth: () => authMock() }));

const getUserOrgMock = vi.fn();
vi.mock('@/lib/org-context', () => ({ getUserOrg: (id: string) => getUserOrgMock(id) }));

// A tiny in-memory stand-in for the two drizzle tables these routes touch.
type Row = Record<string, any>;
const tables: Record<string, Map<string, Row>> = { accounts: new Map(), entitlements: new Map() };
vi.mock('@/lib/db/schema', () => ({
  gcpMarketplaceAccounts: { __t: 'accounts', id: { col: 'id' }, orgId: { col: 'orgId' } },
  gcpMarketplaceEntitlements: { __t: 'entitlements', id: { col: 'id' }, accountId: { col: 'accountId' }, orgId: { col: 'orgId' } },
}));
vi.mock('drizzle-orm', () => ({
  eq: (c: any, v: any) => (r: Row) => r[c.col] === v,
  isNull: (c: any) => (r: Row) => r[c.col] == null,
  and: (...ps: any[]) => (r: Row) => ps.every((p) => p(r)),
}));
const fakeDb = {
  select: () => ({
    from: (t: any) => ({
      where: (p: any) => ({ limit: async () => [...tables[t.__t].values()].filter(p).map((r) => ({ ...r })) }),
    }),
  }),
  insert: (t: any) => ({
    values: async (v: Row) => {
      if (tables[t.__t].has(v.id)) throw new Error('duplicate key');
      tables[t.__t].set(v.id, { ...v });
    },
  }),
  update: (t: any) => ({
    set: (v: Row) => ({
      where: async (p: any) => {
        for (const r of tables[t.__t].values()) if (p(r)) Object.assign(r, v);
      },
    }),
  }),
};
vi.mock('@/lib/db', () => ({ cloudDbAvailable: () => true, getDb: () => fakeDb }));

import { GcpProcurementClient } from '../lib/gcp-procurement';
import { POST as webhookPost } from '../app/api/webhooks/gcp-marketplace/route';
import { POST as resolvePost } from '../app/api/marketplace/google/resolve/route';
import {
  clearGoogleKeyCache,
  GOOGLE_OIDC_KEYS_URL,
  MARKETPLACE_JWT_ISSUER,
  MARKETPLACE_JWT_KEYS_URL,
} from '../lib/google-jwt';

// ---- signing keys ----------------------------------------------------------------------
let marketplaceKey: crypto.KeyObject; // signs sign-up tokens; published as an X.509 cert
let marketplaceCertPem: string;
let oidcKey: crypto.KeyObject; // signs Pub/Sub push tokens; published as a JWK
let oidcJwk: crypto.JsonWebKey;
const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;

beforeAll(() => {
  // A throwaway self-signed certificate, made fresh for each run (no key is committed).
  const dir = mkdtempSync(path.join(tmpdir(), 'gcp-mp-test-'));
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=test',
      '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'),
    ], { stdio: 'ignore' });
    marketplaceKey = crypto.createPrivateKey(readFileSync(path.join(dir, 'k.pem')));
    marketplaceCertPem = readFileSync(path.join(dir, 'c.pem'), 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  oidcKey = pair.privateKey;
  oidcJwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'oidc-1', alg: 'RS256', use: 'sig' };
});

function sign(payload: Record<string, unknown>, key: crypto.KeyObject, kid: string, alg = 'RS256'): string {
  const h = Buffer.from(JSON.stringify({ alg, kid, typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const s = crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), key).toString('base64url');
  return `${h}.${p}.${s}`;
}
const now = () => Math.floor(Date.now() / 1000);

function signupToken(over: Record<string, unknown> = {}, key = marketplaceKey, kid = 'mp-1') {
  return sign({ iss: MARKETPLACE_JWT_ISSUER, aud: 'www.mastyf.ai', sub: 'acc-001', iat: now(), exp: now() + 300, ...over }, key, kid);
}
function pushToken(over: Record<string, unknown> = {}, key = oidcKey) {
  return sign({
    iss: 'https://accounts.google.com', aud: 'https://www.mastyf.ai/api/webhooks/gcp-marketplace',
    email: 'push@test-project.iam.gserviceaccount.com', email_verified: true, iat: now(), exp: now() + 3600, ...over,
  }, key, 'oidc-1');
}

// ---- fetch stand-in: Google key endpoints plus the Procurement API ---------------------
let procurementCalls: Array<{ url: string; method: string }>;
function installFetch(procurement: (url: string, init: any) => any = () => ({})) {
  procurementCalls = [];
  global.fetch = vi.fn(async (url: any, init: any = {}) => {
    const u = String(url);
    if (u === MARKETPLACE_JWT_KEYS_URL) {
      return new Response(JSON.stringify({ 'mp-1': marketplaceCertPem }), { status: 200, headers: { 'cache-control': 'max-age=3600' } });
    }
    if (u === GOOGLE_OIDC_KEYS_URL) {
      return new Response(JSON.stringify({ keys: [oidcJwk] }), { status: 200 });
    }
    procurementCalls.push({ url: u, method: init.method || 'GET' });
    return new Response(JSON.stringify(procurement(u, init)), { status: 200 });
  }) as any;
}

const originalFetch = global.fetch;
beforeEach(() => {
  process.env.GCP_MARKETPLACE_ACCESS_TOKEN = 'test-mock-token';
  process.env.GCP_MARKETPLACE_PROVIDER_ID = 'test-provider';
  process.env.GCP_MARKETPLACE_JWT_AUDIENCE = 'www.mastyf.ai';
  process.env.GCP_PUBSUB_PUSH_AUDIENCE = 'https://www.mastyf.ai/api/webhooks/gcp-marketplace';
  process.env.GCP_PUBSUB_PUSH_SERVICE_ACCOUNT = 'push@test-project.iam.gserviceaccount.com';
  clearGoogleKeyCache();
  tables.accounts.clear();
  tables.entitlements.clear();
  authMock.mockResolvedValue({ user: { id: 'user-1' } });
  getUserOrgMock.mockResolvedValue({ org: { id: 'org-1' }, membership: { role: 'owner' }, policy: null });
  installFetch();
});
afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

function resolveReq(body: unknown) {
  return new NextRequest('http://localhost:3000/api/marketplace/google/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
function pushReq(event: unknown, authorization?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (authorization !== undefined) headers.authorization = authorization;
  return new NextRequest('http://localhost:3000/api/webhooks/gcp-marketplace', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: { data: Buffer.from(JSON.stringify(event)).toString('base64'), messageId: 'msg-999' } }),
  });
}
const creationEvent = {
  eventId: 'evt-001',
  eventType: 'ENTITLEMENT_CREATION_REQUESTED',
  entitlement: { id: 'ent-123', planId: 'starter' },
  account: { id: 'acc-456' },
};

// ---- tests -----------------------------------------------------------------------------
describe('GcpProcurementClient', () => {
  it('normalizes resource names and calls approve on entitlement', async () => {
    const client = new GcpProcurementClient('test-provider');
    await client.approveEntitlement('ent-abc-123');
    expect(procurementCalls).toContainEqual({
      url: 'https://cloudcommerceprocurement.googleapis.com/v1/providers/test-provider/entitlements/ent-abc-123:approve',
      method: 'POST',
    });
  });

  it('has no unverified token-resolution shortcut', () => {
    expect((new GcpProcurementClient() as any).resolveAccount).toBeUndefined();
  });
});

describe('Pub/Sub webhook authentication', () => {
  it('accepts a valid push token and approves the requested entitlement', async () => {
    const res = await webhookPost(pushReq(creationEvent, `Bearer ${pushToken()}`));
    expect(res.status).toBe(200);
    expect((await res.json()).eventId).toBe('evt-001');
    expect(procurementCalls.map((c) => c.url)).toContain(
      'https://cloudcommerceprocurement.googleapis.com/v1/providers/test-provider/entitlements/ent-123:approve'
    );
  });

  const rejected: Array<[string, () => string | undefined]> = [
    ['no Authorization header', () => undefined],
    ['a non-bearer header', () => 'Basic abc'],
    ['garbage', () => 'Bearer not-a-jwt'],
    ['a token signed by another key', () => `Bearer ${pushToken({}, otherKey)}`],
    ['the wrong audience', () => `Bearer ${pushToken({ aud: 'https://evil.example/hook' })}`],
    ['the wrong issuer', () => `Bearer ${pushToken({ iss: 'https://evil.example' })}`],
    ['an expired token', () => `Bearer ${pushToken({ exp: now() - 3600 })}`],
    ['another service account', () => `Bearer ${pushToken({ email: 'someone@else.iam.gserviceaccount.com' })}`],
    ['an unverified email', () => `Bearer ${pushToken({ email_verified: false })}`],
  ];
  for (const [label, header] of rejected) {
    it(`rejects ${label} with 401 and touches nothing`, async () => {
      const res = await webhookPost(pushReq(creationEvent, header()));
      expect(res.status).toBe(401);
      expect(procurementCalls).toHaveLength(0);
      expect(tables.entitlements.size).toBe(0);
    });
  }

  it('rejects every request when the push audience is not configured', async () => {
    delete process.env.GCP_PUBSUB_PUSH_AUDIENCE;
    const res = await webhookPost(pushReq(creationEvent, `Bearer ${pushToken()}`));
    expect(res.status).toBe(401);
  });

  it('rejects every request when the push service account is not configured', async () => {
    delete process.env.GCP_PUBSUB_PUSH_SERVICE_ACCOUNT;
    const res = await webhookPost(pushReq(creationEvent, `Bearer ${pushToken()}`));
    expect(res.status).toBe(401);
  });

  it('still rejects an authenticated but malformed payload with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/webhooks/gcp-marketplace', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pushToken()}` },
      body: JSON.stringify({}),
    });
    expect((await webhookPost(req)).status).toBe(400);
  });
});

describe('Marketplace sign-up resolve', () => {
  it('links a verified account to the signed-in user\'s org and approves it', async () => {
    installFetch((url) => (url.endsWith(':approve') ? {} : { name: 'x', state: 'ACCOUNT_PENDING_APPROVAL', billingAccountId: 'billing-999' }));
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ success: true, approved: true, account: 'providers/test-provider/accounts/acc-001' });
    const row = tables.accounts.get('providers/test-provider/accounts/acc-001');
    expect(row).toMatchObject({ orgId: 'org-1', billingAccountId: 'billing-999', state: 'ACCOUNT_ACTIVE' });
    expect(procurementCalls.map((c) => c.url)).toContain(
      'https://cloudcommerceprocurement.googleapis.com/v1/providers/test-provider/accounts/acc-001:approve'
    );
  });

  it('ignores an orgId in the request body', async () => {
    const res = await resolvePost(resolveReq({ token: signupToken(), orgId: 'victim-org' }));
    expect(res.status).toBe(200);
    expect(tables.accounts.get('providers/test-provider/accounts/acc-001')?.orgId).toBe('org-1');
  });

  it('requires a signed-in user', async () => {
    authMock.mockResolvedValue(null);
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(401);
    expect(tables.accounts.size).toBe(0);
    expect(procurementCalls).toHaveLength(0);
  });

  it('requires an org admin or owner', async () => {
    getUserOrgMock.mockResolvedValue({ org: { id: 'org-1' }, membership: { role: 'viewer' }, policy: null });
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(403);
    expect(tables.accounts.size).toBe(0);
  });

  const badTokens: Array<[string, () => string]> = [
    ['an unsigned (alg none) token', () => {
      const h = Buffer.from(JSON.stringify({ alg: 'none', kid: 'mp-1' })).toString('base64url');
      const p = Buffer.from(JSON.stringify({ iss: MARKETPLACE_JWT_ISSUER, aud: 'www.mastyf.ai', sub: 'acc-001', exp: now() + 300 })).toString('base64url');
      return `${h}.${p}.`;
    }],
    ['a token signed by another key', () => signupToken({}, otherKey)],
    ['a token with an unknown key id', () => signupToken({}, marketplaceKey, 'nope')],
    ['the wrong issuer', () => signupToken({ iss: 'https://evil.example' })],
    ['the wrong audience', () => signupToken({ aud: 'evil.example' })],
    ['an expired token', () => signupToken({ exp: now() - 600 })],
    ['no sub', () => signupToken({ sub: '' })],
    ['a sub that could steer the API path', () => signupToken({ sub: '../entitlements/x' })],
    ['a non-JWT string', () => 'mock-valid-jwt'],
  ];
  for (const [label, tok] of badTokens) {
    it(`rejects ${label} with 401 and links nothing`, async () => {
      const res = await resolvePost(resolveReq({ token: tok() }));
      expect(res.status).toBe(401);
      expect(tables.accounts.size).toBe(0);
      expect(procurementCalls).toHaveLength(0);
    });
  }

  it('rejects every token when the audience is not configured', async () => {
    delete process.env.GCP_MARKETPLACE_JWT_AUDIENCE;
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(401);
  });

  it('never re-links an account that belongs to another org', async () => {
    tables.accounts.set('providers/test-provider/accounts/acc-001', { id: 'providers/test-provider/accounts/acc-001', orgId: 'org-other' });
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(409);
    expect(tables.accounts.get('providers/test-provider/accounts/acc-001')?.orgId).toBe('org-other');
    expect(procurementCalls.some((c) => c.url.endsWith(':approve'))).toBe(false);
  });

  it('claims an account the webhook recorded before sign-up, and its entitlements', async () => {
    tables.accounts.set('providers/test-provider/accounts/acc-001', { id: 'providers/test-provider/accounts/acc-001', orgId: null });
    tables.entitlements.set('ent-1', { id: 'ent-1', accountId: 'providers/test-provider/accounts/acc-001', orgId: null });
    const res = await resolvePost(resolveReq({ token: signupToken() }));
    expect(res.status).toBe(200);
    expect(tables.accounts.get('providers/test-provider/accounts/acc-001')?.orgId).toBe('org-1');
    expect(tables.entitlements.get('ent-1')?.orgId).toBe('org-1');
  });

  it('returns 400 when the token is missing', async () => {
    expect((await resolvePost(resolveReq({}))).status).toBe(400);
  });
});
