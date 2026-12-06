import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ create: vi.fn(), options: [] as unknown[] }));

vi.mock('@anthropic-ai/bedrock-sdk', () => ({
  AnthropicBedrockMantle: class {
    messages = { create: sdk.create };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  },
}));

import { resetAssistClientForTests, runAssist } from '../lib/assist/bedrock';
import { askPrompt, parsePolicyRuleReply } from '../lib/assist/prompts';
import { parseAssistBody } from '../lib/assist/request';
import { checkAssistRateLimit, resetRateLimitClientsForTests } from '../lib/rate-limit';

const PROMPT = { system: 's', user: 'u', maxTokens: 100 };
const ENV = ['MASTYF_BEDROCK_API_KEY', 'MASTYF_BEDROCK_ACCESS_KEY_ID', 'MASTYF_BEDROCK_SECRET_ACCESS_KEY', 'ASSIST_DISABLED', 'ASSIST_MODEL', 'ASSIST_AWS_REGION', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];

describe('assist library', () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const k of ENV) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    sdk.create.mockReset();
    sdk.options.length = 0;
    resetAssistClientForTests();
    resetRateLimitClientsForTests();
  });
  afterEach(() => {
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  describe('runAssist', () => {
    it('is not configured without Mastyf Bedrock credentials, even if ambient AWS ones exist', async () => {
      expect(await runAssist(PROMPT)).toEqual({ ok: false, reason: 'not_configured' });
      expect(sdk.create).not.toHaveBeenCalled();
    });

    it('passes the access keys explicitly and turns thinking off', async () => {
      process.env.MASTYF_BEDROCK_ACCESS_KEY_ID = 'AKIA_TEST';
      process.env.MASTYF_BEDROCK_SECRET_ACCESS_KEY = 'secret';
      process.env.ASSIST_AWS_REGION = 'ap-south-1';
      sdk.create.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: ' hello ' }] });
      expect(await runAssist(PROMPT)).toEqual({ ok: true, text: 'hello', model: 'anthropic.claude-haiku-5-5' });
      expect(sdk.options[0]).toMatchObject({ awsRegion: 'ap-south-1', apiKey: null, awsAccessKey: 'AKIA_TEST', awsSecretAccessKey: 'secret' });
      expect(sdk.create.mock.calls[0][0]).toMatchObject({
        model: 'anthropic.claude-haiku-5-5',
        max_tokens: 100,
        thinking: { type: 'disabled' },
        system: 's',
        messages: [{ role: 'user', content: 'u' }],
      });
    });

    it('treats a refusal, an empty reply and an SDK error as failures', async () => {
      process.env.MASTYF_BEDROCK_API_KEY = 'bedrock-key';
      sdk.create.mockResolvedValueOnce({ stop_reason: 'refusal', content: [] });
      expect(await runAssist(PROMPT)).toEqual({ ok: false, reason: 'refused' });
      sdk.create.mockResolvedValueOnce({ stop_reason: 'end_turn', content: [] });
      expect(await runAssist(PROMPT)).toEqual({ ok: false, reason: 'empty' });
      sdk.create.mockRejectedValueOnce(new Error('403'));
      expect(await runAssist(PROMPT)).toEqual({ ok: false, reason: 'upstream' });
    });

    it('can be switched off with ASSIST_DISABLED', async () => {
      process.env.MASTYF_BEDROCK_API_KEY = 'bedrock-key';
      process.env.ASSIST_DISABLED = 'true';
      expect(await runAssist(PROMPT)).toEqual({ ok: false, reason: 'not_configured' });
    });
  });

  describe('checkAssistRateLimit', () => {
    it('refuses when Redis is not configured, so spend stays bounded', async () => {
      expect(await checkAssistRateLimit('ent1')).toEqual({ success: false, retryAfter: 60, scope: 'service' });
    });
  });

  describe('request and prompt helpers', () => {
    it('defaults history and tools', () => {
      const ask = parseAssistBody(JSON.stringify({ purpose: 'ask', question: 'q', facts: [] }));
      expect(ask.ok && ask.request.purpose === 'ask' && ask.request.history).toEqual([]);
      const rule = parseAssistBody(JSON.stringify({ purpose: 'policy_rule', goal: 'g' }));
      expect(rule.ok && rule.request.purpose === 'policy_rule' && rule.request.tools).toEqual([]);
    });

    it('refuses bodies over 64 KB', () => {
      const big = JSON.stringify({ purpose: 'policy_rule', goal: 'g', tools: [], pad: 'x'.repeat(70_000) });
      expect(parseAssistBody(big)).toEqual({ ok: false });
    });

    it('numbers the facts and keeps the conversation', () => {
      const p = askPrompt({ purpose: 'ask', question: 'q?', facts: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }], history: [{ role: 'assistant', content: 'hi' }] });
      expect(p.user).toBe('Facts:\n[1] A: a\n[2] B: b\n\nConversation so far:\nMastyf: hi\n\nQuestion: q?');
    });

    it('reads a rule reply, with or without a code fence', () => {
      expect(parsePolicyRuleReply('{"yaml":"- name: a","explanation":"e"}')).toEqual({ yaml: '- name: a', explanation: 'e' });
      expect(parsePolicyRuleReply('```json\n{"yaml":"- name: a"}\n```')).toEqual({ yaml: '- name: a', explanation: 'Rule written by Mastyf AI' });
      expect(parsePolicyRuleReply('no')).toBeNull();
      expect(parsePolicyRuleReply('{"explanation":"e"}')).toBeNull();
    });
  });
});
