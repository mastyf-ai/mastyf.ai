'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { safeAuth } from '@/lib/safe-auth';
import { getUserOrg } from '@/lib/org-context';
import { userCanOperateOrg } from '@/lib/org-rbac';
import { disableShadow, enableShadow } from '@/lib/growth/shadow';

async function operableOrg(): Promise<string> {
  const session = await safeAuth();
  if (!session?.user?.id) redirect('/login');
  const ctx = await getUserOrg(session.user.id);
  if (!ctx || !userCanOperateOrg(ctx.membership)) throw new Error('Not allowed');
  return ctx.org.id;
}

/** Switches Protocol X shadow verdicts on for the signed-in workspace. */
export async function enableShadowAction(): Promise<void> {
  await enableShadow(await operableOrg());
  revalidatePath('/dashboard/activity');
}

/** Switches them off and deletes the verdicts already made. */
export async function disableShadowAction(): Promise<void> {
  await disableShadow(await operableOrg());
  revalidatePath('/dashboard/activity');
}
