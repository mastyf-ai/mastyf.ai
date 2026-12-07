import { consoleGate } from '@/components/foresight-console/gate';
import { Sessions } from '@/components/foresight-console/Sessions';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  const { s } = await searchParams;
  return <Sessions initial={s} />;
}
