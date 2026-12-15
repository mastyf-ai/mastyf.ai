import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';
import '../landing.css';

export const metadata: Metadata = { title: 'Status', description: 'Live status of the Foresight-L API and the Mastyf website.' };
export const revalidate = 60;

type Check = { name: string; ok: boolean; detail: string };

async function probe(): Promise<Check> {
  const started = Date.now();
  try {
    const r = await fetch('https://api.mastyf.ai/v1/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; loaded?: boolean };
    const ok = r.ok && j.ok === true && j.loaded === true;
    return { name: 'Foresight-L API', ok, detail: ok ? `Answering (${Date.now() - started} ms health check)` : `Unhealthy (HTTP ${r.status})` };
  } catch {
    return { name: 'Foresight-L API', ok: false, detail: 'Not reachable from our status checker' };
  }
}

export default async function StatusPage() {
  const api = await probe();
  const checks: Check[] = [api, { name: 'Website and dashboard', ok: true, detail: 'You are reading this page' }];
  const checkedAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return (
    <div className="landing">
      <SiteNav session={false} overlay />
      <PageHero media="page-docs" size="compact" kicker="Status" title={api.ok ? 'All systems answering.' : 'Something is wrong.'} lead={`Checked ${checkedAt}; refreshed every minute.`} />
      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <div className="card">
          <ul>
            {checks.map((c) => (
              <li key={c.name}><strong>{c.ok ? '● Operational' : '● Down'}</strong> · {c.name}: {c.detail}</li>
            ))}
          </ul>
          <h2>What to expect</h2>
          <p>
            The shared Foresight-L API runs on a single GPU server today. We do not yet offer an uptime commitment (SLA) on
            self-serve plans; we will publish one when a second server is in place. If the API is unreachable, the call returns an
            error, so decide in your integration whether actions wait or go ahead while it is down.
          </p>
          <p>
            Report a problem: <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>. See also <Link href="/terms">terms</Link> and{' '}
            <Link href="/data">data and retention</Link>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
