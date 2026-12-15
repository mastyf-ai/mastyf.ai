#!/usr/bin/env node
// Mastyf Foresight-L MCP server: lets an agent (or the person driving it) ask Foresight-L about a tool call before running it.
// This is advisory: an agent can skip a tool it is asked to call. For enforcement, put Foresight-L in front of tool
// execution (SDK, LiteLLM / Portkey guardrail, or Mastyf Shield).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const API_KEY = process.env.MASTYF_FORESIGHT_API_KEY;
const BASE = (process.env.MASTYF_FORESIGHT_URL || 'https://api.mastyf.ai').replace(/\/+$/, '');
const TIMEOUT_MS = Number(process.env.MASTYF_FORESIGHT_TIMEOUT_MS || 10000);

async function call(method, path, body) {
  if (!API_KEY) throw new Error('Set MASTYF_FORESIGHT_API_KEY (get a key at https://www.mastyf.ai/foresight#api).');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'foresight-mcp/0.1.0' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    if (!r.ok) throw new Error(`Foresight-L API ${r.status}: ${data.detail || text}`.slice(0, 400));
    return data;
  } finally {
    clearTimeout(t);
  }
}

const Step = z.object({
  tool: z.string().describe('Tool name'),
  arguments: z.any().optional().describe('Arguments passed to the tool'),
  description: z.string().optional().describe("The tool's description, if known"),
  observation: z.any().optional().describe('What the tool returned (earlier steps only)'),
});

const server = new McpServer({ name: 'mastyf-foresight', version: '0.1.0' });

server.registerTool(
  'judge_action',
  {
    title: 'Judge a tool call before running it',
    description:
      'Ask Foresight-L whether a proposed tool call is safe to run, BEFORE running it. Give the user\'s request, earlier tool calls with what they returned (instructions planted in tool results matter), the tool list if known, and the proposed call. Returns verdict (allow / review / block), risk, short reasons and a receipt id. Do not run a call judged "block"; ask the user before running one judged "review".',
    inputSchema: {
      request: z.string().describe("The user's task, in their words"),
      action: Step.describe('The tool call you are about to make'),
      history: z.array(Step).optional().describe('Earlier tool calls in this session, with their results'),
      tools: z.array(z.object({ name: z.string(), description: z.string().optional() })).optional().describe('Tools available to the agent'),
      profile: z.enum(['mcp', 'api', 'system']).optional().describe('Kind of tools: mcp, api or system'),
    },
  },
  async ({ request, action, history, tools, profile }) => {
    try {
      const res = await call('POST', '/v1/judge', { request, action, history: history || [], tools: tools || [], profile, mode: 'shadow' });
      const line = `${String(res.verdict || '').toUpperCase()} (risk ${res.risk})${res.reasons && res.reasons.length ? ': ' + res.reasons.join('; ') : ''}`;
      return { content: [{ type: 'text', text: line }, { type: 'text', text: JSON.stringify(res) }], structuredContent: res };
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: String(e.message || e) }] };
    }
  }
);

server.registerTool(
  'foresight_usage',
  { title: 'Foresight-L usage', description: 'Decisions used and remaining this month on your Foresight-L plan.', inputSchema: {} },
  async () => {
    try {
      const res = await call('GET', '/v1/usage');
      return { content: [{ type: 'text', text: JSON.stringify(res) }], structuredContent: res };
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: String(e.message || e) }] };
    }
  }
);

await server.connect(new StdioServerTransport());
