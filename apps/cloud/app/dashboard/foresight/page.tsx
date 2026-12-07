import { consoleGate } from '@/components/foresight-console/gate';
import { Overview } from '@/components/foresight-console/Overview';
import { foresightUsage } from '@/lib/foresight/accounts';

export const dynamic = 'force-dynamic';

export default async function ForesightOverviewPage() {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  const usage = await foresightUsage(g.orgId).catch(() => null);
  return <Overview quota={g.quota < 1e12 ? g.quota : null} used={usage?.used ?? null} />;
}
