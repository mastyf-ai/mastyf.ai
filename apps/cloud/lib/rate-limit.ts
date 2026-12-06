import { createHash } from 'crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import type { NextRequest } from 'next/server';
import { extractBearerToken, extractRawBearerToken } from './api-keys';

export type RateLimitResult =
  | { success: true }
  | { success: false; retryAfter: number };

let badgeLimiter: Ratelimit | null | undefined;
let deepScanLimiter: Ratelimit | null | undefined;
let reportsLimiter: Ratelimit | null | undefined;
let certificationsLimiter: Ratelimit | null | undefined;
let layaMinuteLimiter: Ratelimit | null | undefined;
let layaDayLimiter: Ratelimit | null | undefined;
let teamJoinLimiter: Ratelimit | null | undefined;
let teamInviteLimiter: Ratelimit | null | undefined;
let rateLimitUnavailableLogged = false;

function getRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function isRateLimitRequired(): boolean {
  return process.env.MASTYF_AI_RATE_LIMIT_REQUIRED === 'true';
}

function getBadgeLimit(): number {
  const raw = process.env.MASTYF_AI_CLOUD_BADGE_RATE_LIMIT;
  const n = raw ? parseInt(raw, 10) : 100;
  return Number.isFinite(n) && n > 0 ? n : 100;
}

function getDeepScanLimit(): number {
  const raw = process.env.MASTYF_AI_CLOUD_DEEP_SCAN_RATE_LIMIT;
  const n = raw ? parseInt(raw, 10) : 10;
  return Number.isFinite(n) && n > 0 ? n : 10;
}

function getReportsLimit(): number {
  const raw = process.env.MASTYF_AI_CLOUD_REPORTS_RATE_LIMIT;
  const n = raw ? parseInt(raw, 10) : 30;
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function getCertificationsLimit(): number {
  const raw = process.env.MASTYF_AI_CLOUD_CERTIFICATIONS_RATE_LIMIT;
  const n = raw ? parseInt(raw, 10) : 30;
  return Number.isFinite(n) && n > 0 ? n : 30;
}

function getBadgeLimiter(): Ratelimit | null {
  if (badgeLimiter !== undefined) return badgeLimiter;
  const redis = getRedis();
  if (!redis) {
    badgeLimiter = null;
    return null;
  }
  badgeLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(getBadgeLimit(), '1 h'),
    prefix: 'mastyf-ai:cloud:badge',
  });
  return badgeLimiter;
}

function getDeepScanLimiter(): Ratelimit | null {
  if (deepScanLimiter !== undefined) return deepScanLimiter;
  const redis = getRedis();
  if (!redis) {
    deepScanLimiter = null;
    return null;
  }
  deepScanLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(getDeepScanLimit(), '1 m'),
    prefix: 'mastyf-ai:cloud:deep-scan',
  });
  return deepScanLimiter;
}

function getReportsLimiter(): Ratelimit | null {
  if (reportsLimiter !== undefined) return reportsLimiter;
  const redis = getRedis();
  if (!redis) {
    reportsLimiter = null;
    return null;
  }
  reportsLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(getReportsLimit(), '1 h'),
    prefix: 'mastyf-ai:cloud:reports',
  });
  return reportsLimiter;
}

function getCertificationsLimiter(): Ratelimit | null {
  if (certificationsLimiter !== undefined) return certificationsLimiter;
  const redis = getRedis();
  if (!redis) {
    certificationsLimiter = null;
    return null;
  }
  certificationsLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(getCertificationsLimit(), '1 h'),
    prefix: 'mastyf-ai:cloud:certifications',
  });
  return certificationsLimiter;
}

function positiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? parseInt(raw, 10) : fallback;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getLayaLimiters(): { minute: Ratelimit; day: Ratelimit } | null {
  if (layaMinuteLimiter === undefined || layaDayLimiter === undefined) {
    const redis = getRedis();
    layaMinuteLimiter = redis
      ? new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(positiveIntEnv('LAYA_RATE_LIMIT_PER_MINUTE', 300), '1 m'),
          prefix: 'mastyf-ai:cloud:laya:minute',
        })
      : null;
    layaDayLimiter = redis
      ? new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(positiveIntEnv('LAYA_DAILY_QUOTA', 50000), '1 d'),
          prefix: 'mastyf-ai:cloud:laya:day',
        })
      : null;
  }
  return layaMinuteLimiter && layaDayLimiter
    ? { minute: layaMinuteLimiter, day: layaDayLimiter }
    : null;
}

type IpTrustMode = 'proxy-secret' | 'vercel' | 'cloudflare' | 'trusted-proxy' | 'untrusted';

function ipTrustMode(): IpTrustMode {
  if (process.env.MASTYF_AI_RATE_LIMIT_PROXY_SECRET) return 'proxy-secret';
  if (process.env.MASTYF_AI_TRUST_PROXY_HEADERS === 'true') return 'trusted-proxy';
  if (process.env.MASTYF_AI_TRUST_CLOUDFLARE === 'true') return 'cloudflare';
  if (process.env.VERCEL === '1') return 'vercel';
  return 'untrusted';
}

function parseFirstForwardedIp(value: string): string | null {
  const first = value.split(',')[0]?.trim();
  return first && first.length > 0 ? first : null;
}

function requestPlatformIp(request: NextRequest): string | null {
  const ip = (request as NextRequest & { ip?: string | null }).ip;
  return ip?.trim() || null;
}

/**
 * Resolve client IP for rate limiting. Spoofable forwarding headers are ignored
 * unless the deployment opts in (Vercel, trusted reverse proxy, or proxy secret).
 */
export function clientIpFromRequest(request: NextRequest): string {
  const mode = ipTrustMode();

  if (mode === 'proxy-secret') {
    const expected = process.env.MASTYF_AI_RATE_LIMIT_PROXY_SECRET!;
    const provided = request.headers.get('x-mastyf-proxy-secret');
    const clientIp = request.headers.get('x-mastyf-client-ip')?.trim();
    if (provided && provided === expected && clientIp) {
      return clientIp;
    }
    return 'untrusted';
  }

  if (mode === 'vercel') {
    const vercelIp = request.headers.get('x-vercel-forwarded-for');
    if (vercelIp) {
      const parsed = parseFirstForwardedIp(vercelIp);
      if (parsed) return parsed;
    }
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
      const parsed = parseFirstForwardedIp(forwarded);
      if (parsed) return parsed;
    }
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
    return requestPlatformIp(request) ?? 'unknown';
  }

  if (mode === 'cloudflare') {
    const cfIp = request.headers.get('cf-connecting-ip')?.trim();
    if (cfIp) return cfIp;
    return requestPlatformIp(request) ?? 'unknown';
  }

  if (mode === 'trusted-proxy') {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
      const parsed = parseFirstForwardedIp(forwarded);
      if (parsed) return parsed;
    }
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
    return requestPlatformIp(request) ?? 'unknown';
  }

  // Untrusted: do not read client-supplied X-Forwarded-For / X-Real-IP.
  return requestPlatformIp(request) ?? 'untrusted';
}

function hashApiKeyForRateLimit(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 32);
}

/** Rate-limit bucket: per API key / bearer when authenticated, otherwise per client IP. */
export function rateLimitKeyFromRequest(request: NextRequest): string {
  const token = extractBearerToken(request.headers.get('authorization'))
    ?? extractRawBearerToken(request.headers.get('authorization'));
  if (token) {
    return `apiKey:${hashApiKeyForRateLimit(token)}`;
  }
  return `ip:${clientIpFromRequest(request)}`;
}

function resolveRateLimitScope(pathname: string): 'deep-scan' | 'reports' | 'badge' | 'certifications' {
  if (pathname.startsWith('/api/v1/deep-scan/')) return 'deep-scan';
  if (pathname.startsWith('/api/v1/reports/')) return 'reports';
  if (pathname.startsWith('/api/v1/certifications')) return 'certifications';
  return 'badge';
}

function getLimiterForPath(pathname: string): Ratelimit | null {
  const scope = resolveRateLimitScope(pathname);
  if (scope === 'deep-scan') return getDeepScanLimiter();
  if (scope === 'reports') return getReportsLimiter();
  if (scope === 'certifications') return getCertificationsLimiter();
  return getBadgeLimiter();
}

function rateLimiterUnavailable(): RateLimitResult {
  if (isRateLimitRequired()) {
    if (!rateLimitUnavailableLogged) {
      rateLimitUnavailableLogged = true;
      console.error(
        '[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN unset but rate limiting is required in production',
      );
    }
    return { success: false, retryAfter: 60 };
  }
  return { success: true };
}

/**
 * Per-workspace limits for /api/v1/laya/classify: a per-minute rate and a daily quota, both keyed
 * by the workspace id. Without Redis, or when Redis fails, the usual missing-Redis rule applies.
 */
export async function checkLayaRateLimit(orgId: string): Promise<RateLimitResult> {
  const limiters = getLayaLimiters();
  if (!limiters) return rateLimiterUnavailable();

  try {
    for (const limiter of [limiters.minute, limiters.day]) {
      const { success, reset } = await limiter.limit(`org:${orgId}`);
      if (!success) {
        return { success: false, retryAfter: Math.max(1, Math.ceil((reset - Date.now()) / 1000)) };
      }
    }
    return { success: true };
  } catch {
    console.error('[rate-limit] Laya rate limiter unreachable');
    return rateLimiterUnavailable();
  }
}

function getTeamJoinLimiter(): Ratelimit | null {
  if (teamJoinLimiter !== undefined) return teamJoinLimiter;
  const redis = getRedis();
  teamJoinLimiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(20, '10 m'), prefix: 'mastyf-ai:cloud:team-join' })
    : null;
  return teamJoinLimiter;
}

function getTeamInviteLimiter(): Ratelimit | null {
  if (teamInviteLimiter !== undefined) return teamInviteLimiter;
  const redis = getRedis();
  teamInviteLimiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(30, '1 h'), prefix: 'mastyf-ai:cloud:team-invite' })
    : null;
  return teamInviteLimiter;
}

async function limitWith(limiter: Ratelimit | null, key: string): Promise<RateLimitResult> {
  if (!limiter) return rateLimiterUnavailable();
  try {
    const { success, reset } = await limiter.limit(key);
    return success ? { success: true } : { success: false, retryAfter: Math.max(1, Math.ceil((reset - Date.now()) / 1000)) };
  } catch {
    console.error('[rate-limit] team rate limiter unreachable');
    return rateLimiterUnavailable();
  }
}

/** Tries at a team join code, per client IP. The code's own try limit is the main defence. */
export function checkTeamJoinRateLimit(request: NextRequest): Promise<RateLimitResult> {
  return limitWith(getTeamJoinLimiter(), `ip:${clientIpFromRequest(request)}`);
}

/** Invitation emails sent per workspace, so the form can't be used to flood someone's inbox. */
export function checkTeamInviteRateLimit(orgId: string): Promise<RateLimitResult> {
  return limitWith(getTeamInviteLimiter(), `org:${orgId}`);
}

let eventsLimiter: Ratelimit | null | undefined;

function getEventsLimiter(): Ratelimit | null {
  if (eventsLimiter !== undefined) return eventsLimiter;
  const redis = getRedis();
  eventsLimiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(240, '1 m'), prefix: 'mastyf-ai:cloud:events' })
    : null;
  return eventsLimiter;
}

/** Activity batches per workspace: clients send one every few seconds, so this only stops a flood. */
export function checkEventsRateLimit(ownerId: string): Promise<RateLimitResult> {
  return limitWith(getEventsLimiter(), `owner:${ownerId}`);
}

export async function checkPublicApiRateLimit(
  request: NextRequest,
  pathname: string,
): Promise<RateLimitResult> {
  const limiter = getLimiterForPath(pathname);

  if (!limiter) {
    if (isRateLimitRequired()) {
      if (!rateLimitUnavailableLogged) {
        rateLimitUnavailableLogged = true;
        console.error(
          '[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN unset but rate limiting is required in production',
        );
      }
      return { success: false, retryAfter: 60 };
    }
    return { success: true };
  }

  const scope = resolveRateLimitScope(pathname);
  const identity = rateLimitKeyFromRequest(request);
  const { success, reset } = await limiter.limit(`${scope}:${identity}`);
  if (success) return { success: true };

  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  return { success: false, retryAfter };
}

let assistLimiters: { minute: Ratelimit; month: Ratelimit; global: Ratelimit } | null | undefined;

function getAssistLimiters(): { minute: Ratelimit; month: Ratelimit; global: Ratelimit } | null {
  if (assistLimiters === undefined) {
    const redis = getRedis();
    assistLimiters = redis
      ? {
          minute: new Ratelimit({
            redis,
            limiter: Ratelimit.slidingWindow(positiveIntEnv('ASSIST_RATE_LIMIT_PER_MINUTE', 10), '1 m'),
            prefix: 'mastyf-ai:cloud:assist:minute',
          }),
          month: new Ratelimit({
            redis,
            limiter: Ratelimit.slidingWindow(positiveIntEnv('ASSIST_MONTHLY_QUOTA', 1000), '30 d'),
            prefix: 'mastyf-ai:cloud:assist:month',
          }),
          global: new Ratelimit({
            redis,
            limiter: Ratelimit.slidingWindow(positiveIntEnv('ASSIST_GLOBAL_DAILY_CAP', 5000), '1 d'),
            prefix: 'mastyf-ai:cloud:assist:global',
          }),
        }
      : null;
  }
  return assistLimiters;
}

export type AssistLimitResult =
  | { success: true; remaining: number }
  | { success: false; retryAfter: number; scope: 'license' | 'service' };

/**
 * Limits for /api/v1/assist, which spends money on every call: a per-minute rate and a 30-day quota
 * per license key, and a daily cap across all keys. Unlike the other limiters this one refuses when
 * Redis is missing or unreachable, so an outage can't turn into an unbounded AWS bill.
 */
export async function checkAssistRateLimit(licenseId: string): Promise<AssistLimitResult> {
  const limiters = getAssistLimiters();
  if (!limiters) return { success: false, retryAfter: 60, scope: 'service' };
  const wait = (reset: number) => Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  try {
    const minute = await limiters.minute.limit(`license:${licenseId}`);
    if (!minute.success) return { success: false, retryAfter: wait(minute.reset), scope: 'license' };
    const month = await limiters.month.limit(`license:${licenseId}`);
    if (!month.success) return { success: false, retryAfter: wait(month.reset), scope: 'license' };
    const global = await limiters.global.limit('all');
    if (!global.success) return { success: false, retryAfter: wait(global.reset), scope: 'service' };
    return { success: true, remaining: month.remaining };
  } catch {
    console.error('[rate-limit] assist rate limiter unreachable');
    return { success: false, retryAfter: 60, scope: 'service' };
  }
}

/** @internal test helper */
export function resetRateLimitClientsForTests(): void {
  assistLimiters = undefined;
  badgeLimiter = undefined;
  deepScanLimiter = undefined;
  reportsLimiter = undefined;
  certificationsLimiter = undefined;
  teamJoinLimiter = undefined;
  teamInviteLimiter = undefined;
  eventsLimiter = undefined;
  layaMinuteLimiter = undefined;
  layaDayLimiter = undefined;
  rateLimitUnavailableLogged = false;
}

let certifiedWriteLimiter: Ratelimit | null | undefined;

function getCertifiedWriteLimiter(): Ratelimit | null {
  if (certifiedWriteLimiter !== undefined) return certifiedWriteLimiter;
  const redis = getRedis();
  certifiedWriteLimiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, '1 h'), prefix: 'mastyf-ai:cloud:certified-write' })
    : null;
  return certifiedWriteLimiter;
}

/** Alert sign-ups and finding disputes, per client IP, so the forms cannot flood inboxes or the review queue. */
export function checkCertifiedWriteRateLimit(request: NextRequest, kind: 'subscribe' | 'dispute'): Promise<RateLimitResult> {
  return limitWith(getCertifiedWriteLimiter(), `${kind}:ip:${clientIpFromRequest(request)}`);
}

let certifiedLookupLimiter: Ratelimit | null | undefined;

function getCertifiedLookupLimiter(): Ratelimit | null {
  if (certifiedLookupLimiter !== undefined) return certifiedLookupLimiter;
  const redis = getRedis();
  certifiedLookupLimiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(60, '1 h'), prefix: 'mastyf-ai:cloud:certified-lookup' })
    : null;
  return certifiedLookupLimiter;
}

/** Batch Certified lookups (`mastyf-ai check`, the PR check), per client IP. */
export function checkCertifiedLookupRateLimit(request: NextRequest): Promise<RateLimitResult> {
  return limitWith(getCertifiedLookupLimiter(), `ip:${clientIpFromRequest(request)}`);
}
