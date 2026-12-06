/** The workspace compliance pack is part of Team and Enterprise. */
import { workspaceTier } from '@/lib/billing/workspace-tier';
import { isPaidTier } from '@/lib/billing/paid-tier';

export const COMPLIANCE_TIERS = new Set(['team', 'enterprise']);

export async function complianceAccess(orgId: string): Promise<{ tier: string; allowed: boolean; paid: boolean }> {
  const tier = await workspaceTier(orgId).catch(() => 'free');
  return { tier, allowed: COMPLIANCE_TIERS.has(tier), paid: isPaidTier(tier) };
}
