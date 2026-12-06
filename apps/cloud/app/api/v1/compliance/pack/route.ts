/**
 * GET /api/v1/compliance/pack?format=html|json&framework=all|eu-ai-act,dpdp,rbi-free-ai,cert-in,soc2
 * The workspace compliance evidence pack (Team and Enterprise), for the signed-in workspace.
 */
import { NextResponse } from 'next/server';
import { safeAuth } from '@/lib/safe-auth';
import { getUserOrg } from '@/lib/org-context';
import { userCanReadOrg } from '@/lib/org-rbac';
import { complianceAccess } from '@/lib/compliance/access';
import { workspaceEvidence } from '@/lib/compliance/workspace-evidence';
import { assess, FRAMEWORKS, frameworksFor, type FrameworkId } from '@/lib/compliance/frameworks';
import { evidenceDigest, renderCompliancePack } from '@/lib/compliance/pack';
import { PRODUCTION_SITE_URL } from '@/lib/product-links';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const session = await safeAuth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const ctx = await getUserOrg(session.user.id);
  if (!ctx || !userCanReadOrg(ctx.membership)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const access = await complianceAccess(ctx.org.id);
  if (!access.allowed) {
    return NextResponse.json({ error: 'The workspace compliance pack is part of Team and Enterprise. See /pricing.' }, { status: 402 });
  }
  const url = new URL(request.url);
  const format = url.searchParams.get('format') === 'json' ? 'json' : 'html';
  const fw = url.searchParams.get('framework') || 'all';
  const ids = fw === 'all' ? 'all' : (fw.split(',').filter((id) => FRAMEWORKS.some((f) => f.id === id)) as FrameworkId[]);
  const evidence = await workspaceEvidence({
    ownerId: ctx.org.id,
    name: ctx.org.name,
    tier: access.paid ? 'paid' : 'free',
    policyYaml: ctx.policy?.yamlContent ?? null,
  });
  const results = assess(evidence, frameworksFor(ids.length ? ids : 'all'));
  const date = evidence.generatedAt.slice(0, 10);
  if (format === 'json') {
    const body = {
      evidence,
      evidenceSha256: evidenceDigest(evidence),
      frameworks: results.map((r) => ({
        id: r.framework.id,
        name: r.framework.name,
        counts: r.counts,
        provisions: r.results.map(({ provision: p, assessment: a }) => ({ citation: p.citation, title: p.title, ...a })),
      })),
    };
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: { 'content-type': 'application/json', 'content-disposition': `attachment; filename="mastyf-compliance-evidence-${date}.json"`, 'cache-control': 'no-store' },
    });
  }
  const html = renderCompliancePack({
    evidence,
    results,
    hostname: ctx.org.name,
    version: 'mastyf.ai',
    site: PRODUCTION_SITE_URL,
    logo: { dark: `${PRODUCTION_SITE_URL}/brand/mark-128-dark.png`, light: `${PRODUCTION_SITE_URL}/brand/mark-128.png` },
  });
  return new NextResponse(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="mastyf-compliance-pack-${date}.html"`, 'cache-control': 'no-store' },
  });
}
