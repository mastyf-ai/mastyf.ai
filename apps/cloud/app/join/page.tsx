import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { JoinDownload } from '@/components/team/JoinDownload';
import { safeAuth } from '@/lib/safe-auth';

export const metadata = {
  title: 'Join your team — Mastyf',
  description: 'Download Mastyf Shield and join the workspace your team lead added you to.',
};

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const [session, { email }] = await Promise.all([safeAuth(), searchParams]);
  return (
    <>
      <SiteNav session={!!session} overlay />
      <PageHero media="hero-datacenter" size="compact" kicker="Mastyf Shield" title="Join your team" lead="Your team lead added you to their Mastyf workspace. Enter the email they added and the code we sent you to download Shield." />
      <main className="page-main">
        <JoinDownload initialEmail={typeof email === 'string' ? email : ''} />
      </main>
      <SiteFooter />
    </>
  );
}
