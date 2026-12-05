import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk';
import type { Prompt } from './prompts';

/**
 * Claude on Amazon Bedrock for Ask Mastyf and the Policy Copilot, billed to Mastyf's AWS account.
 * Vercel reserves the usual AWS_* names, so the credentials come from MASTYF_BEDROCK_* and are
 * always passed explicitly; nothing falls back to ambient AWS credentials.
 */

export const DEFAULT_ASSIST_MODEL = 'anthropic.claude-haiku-5-5';
const DEFAULT_REGION = 'us-east-1';

export type AssistReply =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: 'not_configured' | 'refused' | 'empty' | 'upstream' };

type Credentials = { apiKey: string } | { accessKeyId: string; secretAccessKey: string; sessionToken?: string };

function credentials(): Credentials | null {
  const apiKey = process.env.MASTYF_BEDROCK_API_KEY?.trim();
  if (apiKey) return { apiKey };
  const accessKeyId = process.env.MASTYF_BEDROCK_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.MASTYF_BEDROCK_SECRET_ACCESS_KEY?.trim();
  if (!accessKeyId || !secretAccessKey) return null;
  return { accessKeyId, secretAccessKey, sessionToken: process.env.MASTYF_BEDROCK_SESSION_TOKEN?.trim() || undefined };
}

export function assistConfigured(): boolean {
  return process.env.ASSIST_DISABLED !== 'true' && credentials() !== null;
}

export function assistModel(): string {
  return process.env.ASSIST_MODEL?.trim() || DEFAULT_ASSIST_MODEL;
}

let cached: { key: string; client: AnthropicBedrockMantle } | undefined;

function client(creds: Credentials): AnthropicBedrockMantle {
  const awsRegion = process.env.ASSIST_AWS_REGION?.trim() || DEFAULT_REGION;
  const key = JSON.stringify([awsRegion, creds]);
  if (cached?.key === key) return cached.client;
  const common = { awsRegion, timeout: 25_000, maxRetries: 1 };
  const made =
    'apiKey' in creds
      ? new AnthropicBedrockMantle({ ...common, apiKey: creds.apiKey })
      : new AnthropicBedrockMantle({
          ...common,
          apiKey: null, // never pick up AWS_BEARER_TOKEN_BEDROCK from the environment
          awsAccessKey: creds.accessKeyId,
          awsSecretAccessKey: creds.secretAccessKey,
          awsSessionToken: creds.sessionToken ?? null,
        });
  cached = { key, client: made };
  return made;
}

export async function runAssist(prompt: Prompt): Promise<AssistReply> {
  const creds = credentials();
  if (process.env.ASSIST_DISABLED === 'true' || !creds) return { ok: false, reason: 'not_configured' };
  const model = assistModel();
  try {
    const message = await client(creds).messages.create({
      model,
      max_tokens: prompt.maxTokens,
      thinking: { type: 'disabled' },
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
    });
    if (message.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();
    if (!text) return { ok: false, reason: 'empty' };
    return { ok: true, text, model };
  } catch {
    // Not logging the error: an SDK error can echo the request, which holds the user's records.
    return { ok: false, reason: 'upstream' };
  }
}

/** @internal test helper */
export function resetAssistClientForTests(): void {
  cached = undefined;
}
