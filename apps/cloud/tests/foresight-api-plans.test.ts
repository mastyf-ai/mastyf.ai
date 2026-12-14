import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { API_PLANS, apiPurchaseCode, formatApiPrice, isApiPlanId, parseApiPurchase } from '@/lib/billing/foresight-api-plans';
import { FORESIGHT_API_MIGRATION, nextApiPeriodEnd } from '@/lib/foresight/api-subscriptions';
import { betterForesightPlan, PLAN_QUOTA } from '@/lib/foresight/accounts';
import { parsePurchase } from '@/lib/billing/plans';

describe('standalone Foresight-L API plans', () => {
  it('has the approved prices and allowances (paise)', () => {
    expect(API_PLANS.fapi_starter.amounts).toEqual({ monthly: 149_900, yearly: 1_499_000 });
    expect(API_PLANS.fapi_growth.amounts).toEqual({ monthly: 799_900, yearly: 7_999_000 });
    expect(API_PLANS.fapi_scale.amounts).toEqual({ monthly: 2_999_900, yearly: 29_999_000 });
    expect([API_PLANS.fapi_starter.decisions, API_PLANS.fapi_growth.decisions, API_PLANS.fapi_scale.decisions]).toEqual([20_000, 250_000, 2_000_000]);
    expect(formatApiPrice('fapi_growth')).toContain('7,999');
  });

  it('round-trips purchase codes and never collides with workspace plans', () => {
    expect(parseApiPurchase(apiPurchaseCode('fapi_scale', 'yearly'))).toEqual({ plan: 'fapi_scale', period: 'yearly' });
    expect(parseApiPurchase('developer:monthly')).toBeNull();
    expect(parseApiPurchase('fapi_growth:weekly')).toBeNull();
    expect(parsePurchase('fapi_growth:monthly')).toBeNull();
    expect(isApiPlanId('team')).toBe(false);
  });

  it('renewing the same running plan adds a period; a different plan starts now', () => {
    const now = new Date('2026-12-14T00:00:00Z');
    const running = { plan: 'fapi_growth' as const, expiresAt: new Date('2026-12-20T00:00:00Z') };
    expect(nextApiPeriodEnd(running, 'fapi_growth', 'monthly', now).toISOString()).toBe('2027-01-19T00:00:00.000Z');
    expect(nextApiPeriodEnd(running, 'fapi_scale', 'monthly', now).toISOString()).toBe('2027-01-13T00:00:00.000Z');
    expect(nextApiPeriodEnd(null, 'fapi_starter', 'yearly', now).toISOString()).toBe('2027-12-14T00:00:00.000Z');
  });

  it('a workspace gets the better of its licence and its API plan', () => {
    expect(betterForesightPlan('starter', 'api_growth')).toBe('api_growth');
    expect(betterForesightPlan('enterprise', 'api_scale')).toBe('enterprise');
    expect(betterForesightPlan(null, 'api_starter')).toBe('api_starter');
    expect(PLAN_QUOTA.team).toBe(250_000);
  });

  it('keeps the embedded migration identical to db/migrations/028', () => {
    expect(FORESIGHT_API_MIGRATION.sql).toBe(readFileSync(path.resolve(__dirname, '../db/migrations', FORESIGHT_API_MIGRATION.name), 'utf8'));
  });
});
