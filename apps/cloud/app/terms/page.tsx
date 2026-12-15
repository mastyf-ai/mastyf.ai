import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { CLOUD_NAME, SITE_NAME } from '@/lib/product-links';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';
import '../landing.css';

export default function TermsPage() {
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="Legal" title="Terms of Service" lead="The terms for using the Mastyf website, cloud console and services." />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <div className="card">
          <p><em>Last updated 15 December 2026.</em></p>
          <h2>1. The services</h2>
          <p>
            {CLOUD_NAME} provides the Foresight-L API, the Shield desktop app, the Mastyf Guard plugin, MCP package trust
            scores, a cloud console and related services. By using {SITE_NAME} you agree to these terms. If you use it for an
            organisation, you agree on its behalf.
          </p>
          <h2>2. What Mastyf does and does not promise</h2>
          <p>
            Mastyf reduces risk; it does not remove it. Foresight-L, Guard and our other checks will miss some harmful actions
            and will sometimes stop safe ones; our published test results show both. Mastyf is one layer of defence and does not
            replace backups, least-privilege access, code review, human approval for high-stakes actions or your own security
            controls. You remain responsible for what your agents do and for the decision to allow, hold or block an action.
          </p>
          <p>
            The services are provided &quot;as is&quot; and &quot;as available&quot;. To the extent the law allows, we disclaim all
            warranties, including that the services will catch every harmful action, be uninterrupted or be error-free. Self-serve
            plans have no uptime commitment; see the <Link href="/status">status page</Link>.
          </p>
          <h2>3. Limitation of liability</h2>
          <p>
            To the extent the law allows, we are not liable for indirect or consequential losses, or for loss of data, profit or
            business, including losses caused by an action an agent took or was prevented from taking. Our total liability for any
            claim is limited to the fees you paid us in the 12 months before the claim. Nothing here limits liability that cannot be
            limited by law.
          </p>
          <h2>4. Your account and keys</h2>
          <p>
            Keep your API and licence keys secret; you are responsible for use of your keys. Do not use the services to attack
            others, to probe our systems beyond normal use, to resell access without our agreement, or to extract or copy our models.
          </p>
          <h2>5. Payment and plans</h2>
          <p>
            Paid plans are billed in advance through Razorpay and renew until cancelled. Usage beyond a plan&apos;s monthly decisions
            may be refused until the next period or an upgrade. Audits, pilots and Enterprise are covered by a separate order or contract,
            which takes precedence over these terms where they differ.
          </p>
          <h2>6. Your data</h2>
          <p>
            You own the data you send us. We use it only to provide the services, as described in our <Link href="/privacy">privacy policy</Link>{' '}
            and <Link href="/data">data and retention</Link> page.
          </p>
          <h2>7. Changes, ending and law</h2>
          <p>
            We may update these terms and will note the date above; material changes for paid plans apply from your next billing
            period. You may stop using the services at any time; we may suspend accounts that break these terms. These terms are
            governed by the laws of India.
          </p>
          <p>
            Questions: <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
        <Link href="/">Back to home</Link>
      </main>
      <SiteFooter />
    </div>
  );
}
