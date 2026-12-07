import { consoleGate } from '@/components/foresight-console/gate';
import { Receipts } from '@/components/foresight-console/Receipts';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  return <Receipts />;
}
