import { NextRequest, NextResponse } from 'next/server';
import { gcpProcurement } from '@/lib/gcp-procurement';
import { cloudDbAvailable, getDb } from '@/lib/db';
import { gcpMarketplaceAccounts, gcpMarketplaceEntitlements } from '@/lib/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getUserOrg } from '@/lib/org-context';
import { userCanManageOrg } from '@/lib/org-rbac';
import { GoogleJwtError, verifyMarketplaceSignupToken } from '@/lib/google-jwt';

/** One-line text for logs: values from Google/requests can't start a forged log line. */
function forLog(v: unknown): string {
  return String(v instanceof Error ? v.message : v)
    .replace(/\n|\r/g, ' ')
    .replace(/\u2028|\u2029/g, ' ');
}

/**
 * Google Cloud Marketplace sign-up: links a Marketplace procurement account to the
 * signed-in user's Mastyf organization, then approves the account's sign-up.
 *
 * - The `x-gcp-marketplace-token` JWT is verified (Google's signature, issuer, audience,
 *   expiry); its `sub` is the procurement account ID. Nothing unverified is ever used.
 * - The organization comes from the signed-in session, never from the request body, and
 *   the user must be able to manage it.
 * - An account already linked to another organization is never re-linked.
 */
export async function POST(req: NextRequest) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign in to link your Google Cloud Marketplace purchase.' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const token = body?.token;
  if (typeof token !== 'string' || !token) {
    return NextResponse.json({ error: 'Missing marketplace token' }, { status: 400 });
  }

  let accountId: string;
  try {
    ({ accountId } = await verifyMarketplaceSignupToken(token));
  } catch (err) {
    const reason = err instanceof GoogleJwtError ? err.message : 'verification failed';
    console.warn('[GCP Marketplace Resolve] Rejected sign-up token:', forLog(reason));
    return NextResponse.json({ error: 'Invalid or expired Google Cloud Marketplace token' }, { status: 401 });
  }

  if (!cloudDbAvailable()) {
    return NextResponse.json({ error: 'Account linking is unavailable right now' }, { status: 503 });
  }

  const ctx = await getUserOrg(session.user.id);
  if (!ctx || !userCanManageOrg(ctx.membership)) {
    return NextResponse.json({ error: 'Only an organization admin or owner can link a Marketplace purchase.' }, { status: 403 });
  }
  const orgId = ctx.org.id;
  const accountName = `providers/${gcpProcurement.getProviderId()}/accounts/${accountId}`;

  try {
    const db = getDb();
    const existing = await db
      .select()
      .from(gcpMarketplaceAccounts)
      .where(eq(gcpMarketplaceAccounts.id, accountName))
      .limit(1);

    if (existing.length > 0 && existing[0].orgId && existing[0].orgId !== orgId) {
      console.warn('[GCP Marketplace Resolve] Account already linked to another org:', forLog(accountName));
      return NextResponse.json({ error: 'This Marketplace account is already linked to another organization.' }, { status: 409 });
    }

    let accountDetails: any = null;
    try {
      accountDetails = await gcpProcurement.getAccount(accountName);
    } catch (accErr) {
      console.warn('[GCP Marketplace Resolve] Could not fetch account details:', forLog(accErr));
    }

    if (existing.length === 0) {
      await db.insert(gcpMarketplaceAccounts).values({
        id: accountName,
        orgId,
        billingAccountId: accountDetails?.billingAccountId || null,
        state: accountDetails?.state || 'ACCOUNT_PENDING_APPROVAL',
        rawPayload: JSON.stringify(accountDetails || {}),
      });
    } else {
      // Claim only if still unlinked, so two concurrent sign-ups can't both win.
      await db
        .update(gcpMarketplaceAccounts)
        .set({ orgId, updatedAt: new Date() })
        .where(and(eq(gcpMarketplaceAccounts.id, accountName), isNull(gcpMarketplaceAccounts.orgId)));
      const after = await db
        .select()
        .from(gcpMarketplaceAccounts)
        .where(eq(gcpMarketplaceAccounts.id, accountName))
        .limit(1);
      if (after[0]?.orgId !== orgId) {
        return NextResponse.json({ error: 'This Marketplace account is already linked to another organization.' }, { status: 409 });
      }
    }

    await db
      .update(gcpMarketplaceEntitlements)
      .set({ orgId, updatedAt: new Date() })
      .where(and(eq(gcpMarketplaceEntitlements.accountId, accountName), isNull(gcpMarketplaceEntitlements.orgId)));
  } catch (dbErr) {
    console.error('[GCP Marketplace Resolve] Could not link account:', forLog(dbErr));
    return NextResponse.json({ error: 'Could not link the Marketplace account' }, { status: 500 });
  }

  // Approve the sign-up only after the account is linked to an organization.
  let approved = true;
  try {
    await gcpProcurement.approveAccount(accountName);
  } catch (approveErr) {
    approved = false;
    console.warn('[GCP Marketplace Resolve] Account approval failed:', forLog(approveErr));
  }

  if (approved) {
    try {
      await getDb()
        .update(gcpMarketplaceAccounts)
        .set({ state: 'ACCOUNT_ACTIVE', updatedAt: new Date() })
        .where(eq(gcpMarketplaceAccounts.id, accountName));
    } catch {
      // the state refreshes on the next account event
    }
  }

  return NextResponse.json(
    { success: true, account: accountName, approved },
    { status: approved ? 200 : 202 }
  );
}
