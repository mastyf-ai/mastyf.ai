import { consoleGate } from '@/components/foresight-console/gate';
import { LiveFeed } from '@/components/foresight-console/LiveFeed';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string; q?: string }> }) {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  const { s, q } = await searchParams;
  return <LiveFeed initialSession={s} initialQuery={q} />;
}
