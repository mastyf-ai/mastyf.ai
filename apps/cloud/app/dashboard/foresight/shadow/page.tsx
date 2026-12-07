import { consoleGate } from '@/components/foresight-console/gate';
import { Shadow } from '@/components/foresight-console/Shadow';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const g = await consoleGate();
  if (!g.ready) return g.panel;
  return <Shadow canManage={g.canManage} />;
}
