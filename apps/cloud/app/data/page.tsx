import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';
import '../landing.css';

export const metadata: Metadata = {
  title: 'Data processing and retention',
  description: 'What the Foresight-L API stores, for how long, and the data processing terms we sign with business customers.',
};

export default function DataPage() {
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="Legal" title="Data processing and retention" lead="What we keep when your agents ask Foresight-L for a verdict, and what we never keep." />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <div className="card">
          <h2>What the Foresight-L API stores</h2>
          <ul>
            <li><strong>By default, per decision:</strong> a decision id, your workspace, the time, the tool name, the policy profile and mode, the verdict, the risk score and how long the decision took. This is what your dashboard and usage counts are built from.</li>
            <li><strong>Not stored by default:</strong> the action itself (command, arguments, file contents, observations). It is processed in memory to reach the verdict and then discarded. A workspace admin can switch on payload storage in the policy settings, for example to review held actions; it is off unless you turn it on.</li>
            <li><strong>Signed receipts</strong> commit to the action only by a salted hash, so a receipt never contains the payload, secrets or personal data.</li>
            <li><strong>Training:</strong> we do not train our models on customer actions or decisions without a separate written agreement.</li>
          </ul>
          <h2>Retention and deletion</h2>
          <p>
            Decision records are kept while your workspace is active so you can audit them. Ask us at{' '}
            <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a> and we delete your workspace&apos;s decision records, stored payloads
            and API keys within 30 days, or sooner when you close your account. Billing records are kept as tax law requires.
          </p>
          <h2>Where it runs</h2>
          <p>
            The shared API runs on Amazon Web Services in the United States (us-east-1). The website and dashboard are hosted on Vercel. Enterprise customers can run Foresight-L in their own cloud account,
            in which case actions never reach our servers.
          </p>
          <h2>Data processing agreement</h2>
          <p>
            Business customers can sign a data processing agreement with us covering the points above: we process data only
            on your instructions, keep it confidential, secure it, use sub-processors only as listed (Amazon Web Services for
            hosting, and Amazon Bedrock for Mastyf AI answers in Shield; Vercel for the website and dashboard; Razorpay for payments), help you answer data-subject requests, tell you without undue delay about a
            breach that affects your data, and delete it when the contract ends. Email{' '}
            <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a> to request one. See also our <Link href="/privacy">privacy policy</Link>{' '}
            and <Link href="/terms">terms</Link>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
