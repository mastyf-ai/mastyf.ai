/**
 * Verifies RS256 JWTs signed by Google, with Node's own crypto (no extra dependency).
 *
 * Two uses:
 *  - the Cloud Marketplace sign-up token (`x-gcp-marketplace-token`), signed by the
 *    cloud-commerce-partner service account, whose keys Google publishes as X.509 certificates;
 *  - the OIDC token Pub/Sub attaches to authenticated push requests, whose keys are
 *    Google's OAuth2 JWKs.
 *
 * Everything that is not a well-formed, correctly signed, unexpired token with the expected
 * issuer and audience is rejected. Callers get a fixed reason string, never the token.
 */
import crypto from 'node:crypto';

export const MARKETPLACE_JWT_ISSUER =
  'https://www.googleapis.com/robot/v1/metadata/x509/cloud-commerce-partner@system.gserviceaccount.com';
export const MARKETPLACE_JWT_KEYS_URL = MARKETPLACE_JWT_ISSUER;

export const GOOGLE_OIDC_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
export const GOOGLE_OIDC_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

export type GoogleJwtPayload = {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
  email?: string;
  email_verified?: boolean;
  [claim: string]: unknown;
};

export class GoogleJwtError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'GoogleJwtError';
  }
}

type KeyFormat = 'x509' | 'jwk';
type KeySet = { keys: Map<string, crypto.KeyObject>; expiresAt: number; fetchedAt: number };

const keyCache = new Map<string, KeySet>();
const DEFAULT_KEY_TTL_MS = 60 * 60 * 1000;
const MAX_KEY_TTL_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_S = 60;
/** An unknown kid triggers at most one refetch per this interval, so forged tokens can't make us hammer Google. */
const MIN_REFETCH_MS = 60 * 1000;
const MAX_TOKEN_LENGTH = 16 * 1024;

/** Test hook: forget cached signing keys. */
export function clearGoogleKeyCache(): void {
  keyCache.clear();
}

function ttlFrom(res: Response): number {
  const m = /max-age=(\d+)/i.exec(res.headers.get('cache-control') ?? '');
  if (!m) return DEFAULT_KEY_TTL_MS;
  return Math.min(Number(m[1]) * 1000, MAX_KEY_TTL_MS);
}

async function fetchKeys(url: string, format: KeyFormat): Promise<KeySet> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, redirect: 'error' });
  if (!res.ok) throw new GoogleJwtError('signing keys unavailable');
  const body = (await res.json()) as unknown;
  const keys = new Map<string, crypto.KeyObject>();

  if (format === 'x509') {
    if (!body || typeof body !== 'object') throw new GoogleJwtError('signing keys unavailable');
    for (const [kid, pem] of Object.entries(body as Record<string, unknown>)) {
      if (typeof pem !== 'string') continue;
      try {
        keys.set(kid, new crypto.X509Certificate(pem).publicKey);
      } catch {
        // skip an unreadable certificate; the others still work
      }
    }
  } else {
    const list = (body as { keys?: unknown })?.keys;
    if (Array.isArray(list)) {
      for (const jwk of list as Array<Record<string, unknown>>) {
        if (typeof jwk?.kid !== 'string' || jwk.kty !== 'RSA') continue;
        try {
          keys.set(jwk.kid, crypto.createPublicKey({ key: jwk as crypto.JsonWebKey, format: 'jwk' }));
        } catch {
          // skip
        }
      }
    }
  }
  if (keys.size === 0) throw new GoogleJwtError('signing keys unavailable');
  return { keys, expiresAt: Date.now() + ttlFrom(res), fetchedAt: Date.now() };
}

async function keyFor(url: string, format: KeyFormat, kid: string): Promise<crypto.KeyObject> {
  let set = keyCache.get(url);
  const unknownKid = !!set && !set.keys.has(kid) && Date.now() - set.fetchedAt >= MIN_REFETCH_MS;
  if (!set || set.expiresAt <= Date.now() || unknownKid) {
    // Refetch on expiry, or once when the kid is unknown (Google rotates keys).
    set = await fetchKeys(url, format);
    keyCache.set(url, set);
  }
  const key = set.keys.get(kid);
  if (!key) throw new GoogleJwtError('unknown signing key');
  return key;
}

function decodeSegment(seg: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(seg)) throw new GoogleJwtError('malformed token');
  try {
    const value = JSON.parse(Buffer.from(seg, 'base64url').toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new GoogleJwtError('malformed token');
  }
}

export type VerifyOptions = {
  keysUrl: string;
  keyFormat: KeyFormat;
  issuers: string[];
  /** The audience the token must name. Required: an unset audience rejects every token. */
  audience: string | undefined;
  /** Seconds since the epoch; defaults to now. */
  now?: number;
};

export async function verifyGoogleJwt(token: unknown, opts: VerifyOptions): Promise<GoogleJwtPayload> {
  if (!opts.audience) throw new GoogleJwtError('audience not configured');
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    throw new GoogleJwtError('malformed token');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new GoogleJwtError('malformed token');
  const [h, p, s] = parts;

  const header = decodeSegment(h);
  if (header.alg !== 'RS256') throw new GoogleJwtError('unsupported algorithm');
  if (typeof header.kid !== 'string' || !header.kid) throw new GoogleJwtError('missing key id');
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new GoogleJwtError('malformed token');

  const key = await keyFor(opts.keysUrl, opts.keyFormat, header.kid);
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'));
  if (!ok) throw new GoogleJwtError('bad signature');

  const payload = decodeSegment(p) as GoogleJwtPayload;
  const now = opts.now ?? Math.floor(Date.now() / 1000);

  if (typeof payload.iss !== 'string' || !opts.issuers.includes(payload.iss)) {
    throw new GoogleJwtError('wrong issuer');
  }
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(opts.audience)) throw new GoogleJwtError('wrong audience');
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_S < now) {
    throw new GoogleJwtError('expired token');
  }
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_S > now) {
    throw new GoogleJwtError('token not yet valid');
  }
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_S > now) {
    throw new GoogleJwtError('token issued in the future');
  }
  return payload;
}

/** The Cloud Marketplace sign-up token. Returns the procurement account ID (`sub`). */
export async function verifyMarketplaceSignupToken(token: unknown): Promise<{ accountId: string; payload: GoogleJwtPayload }> {
  const payload = await verifyGoogleJwt(token, {
    keysUrl: MARKETPLACE_JWT_KEYS_URL,
    keyFormat: 'x509',
    issuers: [MARKETPLACE_JWT_ISSUER],
    audience: process.env.GCP_MARKETPLACE_JWT_AUDIENCE?.trim(),
  });
  const sub = payload.sub;
  if (typeof sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sub)) {
    throw new GoogleJwtError('missing account id');
  }
  return { accountId: sub, payload };
}

/**
 * The OIDC token on a Pub/Sub authenticated push request. The push subscription must be
 * set up with this audience and service account.
 */
export async function verifyPubSubPushToken(authorization: string | null): Promise<GoogleJwtPayload> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
  if (!m) throw new GoogleJwtError('missing bearer token');
  const serviceAccount = process.env.GCP_PUBSUB_PUSH_SERVICE_ACCOUNT?.trim();
  if (!serviceAccount) throw new GoogleJwtError('push service account not configured');
  const payload = await verifyGoogleJwt(m[1], {
    keysUrl: GOOGLE_OIDC_KEYS_URL,
    keyFormat: 'jwk',
    issuers: GOOGLE_OIDC_ISSUERS,
    audience: process.env.GCP_PUBSUB_PUSH_AUDIENCE?.trim(),
  });
  if (payload.email !== serviceAccount || payload.email_verified !== true) {
    throw new GoogleJwtError('wrong push service account');
  }
  return payload;
}
