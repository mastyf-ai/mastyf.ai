import { Metadata } from 'next';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { PricingSection } from '@/components/landing/PricingSection';
import { PricingFaq } from '@/components/pricing/PricingGuide';
import { ThreeWays } from '@/components/pricing/ThreeWays';
import { ApiPlans } from '@/components/foresight/ApiPlans';
import './pricing.css';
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
      <PageHero media="page-pricing" size="compact" kicker="Pricing" title="Simple pricing." lead="Start free. Pay for Foresight-L when your agents touch real systems. Talk to us for a pilot on your own agents." />
      <main className="page-main">
        <ThreeWays />
        <section className="section pricing-sub" id="api" aria-labelledby="api-title">
          <h2 id="api-title">Foresight-L API plans</h2>
          <p>Pay monthly in rupees (UPI, cards, netbanking; international cards accepted). Your key appears in the dashboard as soon as the payment goes through. Every plan starts in shadow mode.</p>
          <ApiPlans signedIn={!!session} />
        </section>
        <section className="section pricing-sub" id="shield-plans" aria-labelledby="shield-plans-title">
          <h2 id="shield-plans-title">Shield desktop app plans</h2>
          <p>For people guarding agents on their own computer (Claude Desktop, Cursor) with the Shield app. Developer Pro and Team include Foresight-L decisions.</p>
          <PricingSection signedIn={!!session} offer={offer} />
        </section>
        <PricingFaq />
      </main>
      <SiteFooter />
    </>
  );
}
