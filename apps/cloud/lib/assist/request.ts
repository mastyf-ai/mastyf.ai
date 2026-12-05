import { z } from 'zod';

/**
 * What Shield may send to /api/v1/assist. The prompts are written here on the server, so a key
 * holder can only ask about their own Shield records or ask for a policy rule, not use the model
 * for anything else. Call arguments are never part of either shape.
 */

export const MAX_BODY_BYTES = 64 * 1024;

const text = (max: number) => z.string().trim().min(1).max(max);

const askBody = z
  .object({
    purpose: z.literal('ask'),
    question: text(1000),
    facts: z.array(z.object({ title: text(200), text: text(2000) }).strict()).max(12),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: text(2000) }).strict())
      .max(6)
      .default([]),
  })
  .strict();

const policyRuleBody = z
  .object({
    purpose: z.literal('policy_rule'),
    goal: text(500),
    tools: z.array(text(128)).max(200).default([]),
  })
  .strict();

const assistBody = z.discriminatedUnion('purpose', [askBody, policyRuleBody]);

export type AssistRequest = z.infer<typeof assistBody>;
export type AskRequest = z.infer<typeof askBody>;
export type PolicyRuleRequest = z.infer<typeof policyRuleBody>;

export function parseAssistBody(raw: string): { ok: true; request: AssistRequest } | { ok: false } {
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return { ok: false };
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  const parsed = assistBody.safeParse(body);
  return parsed.success ? { ok: true, request: parsed.data } : { ok: false };
}
