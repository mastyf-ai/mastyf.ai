/**
 * Standalone Foresight-L API plans (from 14 Dec 2026): the pre-execution action judge on its own, without Shield.
 * Sold through the same Razorpay checkout as the workspace plans, but they grant a Foresight-L API subscription,
 * never a Shield licence, seats or devices. Prices live here, on the server's side of the checkout.
 */
import type { BillingPeriod } from './plans';

export type ApiPlanId = 'fapi_starter' | 'fapi_growth' | 'fapi_scale';
/** The plan name on the Foresight-L API (foresight-api store.PLANS). */
export type ApiTenantPlan = 'api_starter' | 'api_growth' | 'api_scale';

export type ApiPlan = {
  id: ApiPlanId;
  name: string;
  /** In paise (₹1 = 100 paise). Yearly is ten months' price. */
  amounts: Record<BillingPeriod, number>;
  decisions: number;
  tenantPlan: ApiTenantPlan;
  forWho: string;
};

export const API_PLANS: Record<ApiPlanId, ApiPlan> = {
  fapi_starter: { id: 'fapi_starter', name: 'API Starter', amounts: { monthly: 149_900, yearly: 1_499_000 }, decisions: 20_000, tenantPlan: 'api_starter', forWho: 'One developer, one agent' },
  fapi_growth: { id: 'fapi_growth', name: 'API Growth', amounts: { monthly: 799_900, yearly: 7_999_000 }, decisions: 250_000, tenantPlan: 'api_growth', forWho: 'Teams with agents in production' },
  fapi_scale: { id: 'fapi_scale', name: 'API Scale', amounts: { monthly: 2_999_900, yearly: 29_999_000 }, decisions: 2_000_000, tenantPlan: 'api_scale', forWho: 'High-volume agent fleets' },
};

export const API_PLAN_ORDER: ApiPlanId[] = ['fapi_starter', 'fapi_growth', 'fapi_scale'];
/** Days of a money-back window, stated on the product page and in the checkout copy. */
export const API_MONEY_BACK_DAYS = 7;

export function isApiPlanId(value: unknown): value is ApiPlanId {
  return value === 'fapi_starter' || value === 'fapi_growth' || value === 'fapi_scale';
}

/** razorpay_orders.plan for an API purchase: "fapi_growth:monthly". */
export function apiPurchaseCode(plan: ApiPlanId, period: BillingPeriod): string {
  return `${plan}:${period}`;
}

export function parseApiPurchase(code: string): { plan: ApiPlanId; period: BillingPeriod } | null {
  const [plan, period, ...rest] = code.split(':');
  if (!isApiPlanId(plan) || (period !== 'monthly' && period !== 'yearly') || rest.length) return null;
  return { plan, period };
}

export function formatApiPrice(plan: ApiPlanId, period: BillingPeriod = 'monthly'): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(API_PLANS[plan].amounts[period] / 100);
}
