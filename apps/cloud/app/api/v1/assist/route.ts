import { NextResponse } from 'next/server';
import { extractRawBearerToken } from '@/lib/api-keys';
import { runAssist } from '@/lib/assist/bedrock';
import { askPrompt, parsePolicyRuleReply, policyRulePrompt } from '@/lib/assist/prompts';
import { parseAssistBody } from '@/lib/assist/request';
import { deviceDecision, DEVICE_LIMIT_MESSAGE, entitlementActive, findIssuedEntitlement } from '@/lib/billing/license-keys';
import { checkAssistRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const LICENSE_KEY_PREFIX = 'MG-';
const NO_STORE = { 'Cache-Control': 'no-store' };

function error(status: number, message: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: { ...NO_STORE, ...headers } });
}

/**
 * Mastyf AI for Shield's Ask Mastyf page and Policy Copilot, for paid license keys only. The prompt
 * is built here from structured fields, so the endpoint can't be used as a general model. The key,
 * the question and the records are never logged, stored or echoed.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const raw = extractRawBearerToken(request.headers.get('authorization'));
    if (!raw?.startsWith(LICENSE_KEY_PREFIX)) return error(401, 'Unauthorized');

    const entitlement = await findIssuedEntitlement(raw);
    if (!entitlement) return error(401, 'Unauthorized');
    if (!entitlementActive(entitlement)) return error(402, 'Mastyf AI needs a paid Shield plan');
    const device = request.headers.get('x-mastyf-device')?.trim() ?? '';
    const secret = request.headers.get('x-mastyf-device-secret')?.trim() || undefined;
    if (deviceDecision(entitlement, device, secret) !== 'allow') return error(403, DEVICE_LIMIT_MESSAGE);

    // Parse before counting, so a malformed request doesn't use up the user's quota.
    const parsed = parseAssistBody(await request.text());
    if (!parsed.ok) return error(400, 'Invalid request');

    const limit = await checkAssistRateLimit(entitlement.id);
    if (!limit.success) {
      const message = limit.scope === 'license' ? 'Mastyf AI limit reached' : 'Mastyf AI is busy';
      return error(limit.scope === 'license' ? 429 : 503, message, { 'Retry-After': String(limit.retryAfter) });
    }

    const req = parsed.request;
    const reply = await runAssist(req.purpose === 'ask' ? askPrompt(req) : policyRulePrompt(req));
    if (!reply.ok) {
      if (reply.reason === 'refused') return error(422, 'Mastyf AI declined this request');
      return error(503, 'Mastyf AI unavailable');
    }

    if (req.purpose === 'ask') {
      return NextResponse.json({ text: reply.text, model: reply.model, remaining: limit.remaining }, { headers: NO_STORE });
    }
    const rule = parsePolicyRuleReply(reply.text);
    if (!rule) return error(502, 'Mastyf AI returned an unreadable rule');
    return NextResponse.json({ ...rule, model: reply.model, remaining: limit.remaining }, { headers: NO_STORE });
  } catch {
    // Deliberately not logging the error: it may carry the key or the user's records.
    console.error('[assist] request failed');
    return error(503, 'Mastyf AI unavailable');
  }
}
