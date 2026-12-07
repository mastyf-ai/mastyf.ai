import { consoleGate } from '@/components/foresight-console/gate';
import { Playground } from '@/components/foresight-console/Playground';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  return <Playground />;
}
