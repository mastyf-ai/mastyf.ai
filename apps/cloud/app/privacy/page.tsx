import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';
import '../landing.css';

export default function PrivacyPage() {
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="Legal" title="Privacy Policy" lead="What we collect, why, and how we protect it." />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <div className="card">
          <p>
            We collect account information from Google or GitHub OAuth (email, name, profile image)
            to operate your organization on the optional cloud control plane.
          </p>
          <p>
            Policy YAML and API key metadata are stored in our database to provide the control
            plane.
          </p>
          <p>
            Mastyf AI (Ask Mastyf and the Policy Copilot in the paid Shield app) sends your question
            and the matching facts from your PC to our server: tool, server and agent names, block
            reasons, totals and policy rules. Call arguments are never sent. We pass them to Claude
            on Amazon Bedrock to write the answer, and neither we nor Bedrock store the question or
            the facts. We keep only a usage count per license key, for the monthly limit. You can
            turn Mastyf AI off in Shield, or use your own AI key instead.
          </p>
          <p>
            You may request deletion by contacting{' '}
            <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
        <Link href="/">Back to home</Link>
      </main>
      <SiteFooter />
    </div>
  );
}
