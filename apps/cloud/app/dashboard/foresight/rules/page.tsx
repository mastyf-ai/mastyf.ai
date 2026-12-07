import { consoleGate } from '@/components/foresight-console/gate';
import { Rules } from '@/components/foresight-console/Rules';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tool?: string; effect?: string }> }) {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  const { tool, effect } = await searchParams;
  return <Rules canManage={g.canManage} prefill={{ tool, effect: effect === 'allow' || effect === 'block' || effect === 'review' ? effect : undefined }} />;
}
