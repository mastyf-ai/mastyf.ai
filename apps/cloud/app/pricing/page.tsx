import { Metadata } from 'next';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { PricingSection } from '@/components/landing/PricingSection';
import { FreeVsPaid } from '@/components/pricing/FreeVsPaid';
import { ForesightOffers, PlanChooser, PricingFaq, ProductMatrix } from '@/components/pricing/PricingGuide';
import { developerOfferFor, type DeveloperOffer } from '@/lib/billing/fulfillment';
import { getUserOrg } from '@/lib/org-context';
import { safeAuth } from '@/lib/safe-auth';

export const metadata: Metadata = {
  title: 'Pricing — Mastyf',
  description:
    'Mastyf pricing: free open-source core, Developer Pro and Team plans for the Shield app and Protocol X, and Enterprise with Foresight-L and Authority. Start with an Agent Action Audit or a free two-week pilot.',
};

/** The launch offer for this visitor. If it can't be read the page still renders, without a count. */
async function offerForVisitor(userId: string | undefined): Promise<DeveloperOffer | null> {
  try {
    const ctx = userId ? await getUserOrg(userId) : null;
    return await developerOfferFor(ctx?.org.id ?? null);
  } catch {
    return null;
  }
}

export default async function PricingPage() {
  const session = await safeAuth();
  const offer = await offerForVisitor(session?.user?.id);

  return (
    <>
      <SiteNav session={!!session} overlay />
      <PageHero media="page-pricing" size="compact" kicker="Pricing" title="Know exactly what you get." lead="Self-serve plans protect your agents today, from free to Team. Foresight-L and Authority start with an audit or a free two-week pilot." />
      <main className="page-main">
        <PlanChooser />
        <PricingSection signedIn={!!session} offer={offer} />
        <ProductMatrix />
        <ForesightOffers />
        <FreeVsPaid />
        <PricingFaq />
      </main>
      <SiteFooter />
    </>
  );
}
