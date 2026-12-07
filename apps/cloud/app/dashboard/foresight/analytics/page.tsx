import { consoleGate } from '@/components/foresight-console/gate';
import { Analytics } from '@/components/foresight-console/Analytics';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  return <Analytics />;
}
