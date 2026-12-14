'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { safeAuth } from '@/lib/safe-auth';
import { getUserOrg } from '@/lib/org-context';
import { userCanManageOrg } from '@/lib/org-rbac';
import { ensureForesight, revealForesightKey, rotateForesightKey , foresightEntitlement } from '@/lib/foresight/accounts';
import { workspaceTier } from '@/lib/billing/workspace-tier';

async function managedOrg() {
  const session = await safeAuth();
  if (!session?.user?.id) redirect('/login');
  const ctx = await getUserOrg(session.user.id);
  if (!ctx || !userCanManageOrg(ctx.membership)) throw new Error('Only workspace admins can manage the Foresight-L key.');
  return ctx.org;
}

export type KeyResult = { key: string } | { error: string };

/** The workspace's Foresight-L key in clear, for an admin who asked to see it. */
export async function revealKeyAction(): Promise<KeyResult> {
  const org = await managedOrg();
  const r = await ensureForesight({ ownerId: org.id, tier: await workspaceTier(org.id), name: org.name, ...(await foresightEntitlement(org.id)) });
  if (!r.ok) return { error: r.reason === 'not-paid' ? 'Foresight-L comes with the paid plans.' : 'Foresight-L could not be reached. Try again in a minute.' };
  const key = await revealForesightKey(org.id);
  return key ? { key } : { error: 'No key on file. Create a new one.' };
}

/** Revokes the current key everywhere (Shield, CLI, your own code) and returns the new one. */
export async function rotateKeyAction(): Promise<KeyResult> {
  const org = await managedOrg();
  const r = await rotateForesightKey(org.id);
  revalidatePath('/dashboard/foresight/setup');
  if (!r.ok) return { error: 'Could not create a new key. Try again in a minute.' };
  const key = await revealForesightKey(org.id);
  return key ? { key } : { error: 'Could not read the new key.' };
}
