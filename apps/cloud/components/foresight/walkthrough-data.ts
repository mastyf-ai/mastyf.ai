/**
 * The Foresight-L setup walkthrough, by how the reader's agents run. Only routes that work with what is published today
 * are listed. When a client changes (a new flag, a new failure default), change it here.
 */
const API = 'https://api.mastyf.ai';

export type Route = {
  id: 'curl' | 'connect' | 'python' | 'js' | 'litellm' | 'portkey' | 'shield' | 'claude-code';
  label: string;
  /** What this route puts Foresight-L in front of. */
  covers: string;
  connect: { text: string; code?: string[] };
  first: { text: string; code?: string };
  /** What the client needs, once an admin has switched the workspace to enforce. */
  enforce: { text: string; code?: string };
  /** What people see when a call is held. */
  held: string;
  /** What happens to a call when Foresight-L cannot be reached. */
  outage: string;
};

const FIRST_CURL = `curl -s ${API}/v1/judge \\
  -H "Authorization: Bearer $MASTYF_FORESIGHT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"request": "Run the tests",
       "session_id": "first-check",
       "action": {"tool": "bash", "arguments": {"command": "npm test"}}}'`;

export const ROUTES: Route[] = [
  {
    id: 'curl',
    label: 'Any agent (HTTP API)',
    covers: 'Any agent, in any language or framework. It checks every tool call you send, so put it in the one place your agent runs tools.',
    connect: {
      text: 'Just before a tool runs, send what the user asked, what earlier tools returned, and the call the agent wants to make. Run the tool only if “enforce” in the answer is “allow”; in shadow mode it always is.',
      code: [
        'export MASTYF_FORESIGHT_API_KEY=<your fsk_ key>',
        `POST ${API}/v1/judge
Authorization: Bearer <your fsk_ key>
Content-Type: application/json

{
  "request": "<what the user asked>",
  "session_id": "<one id per agent run>",
  "history": [
    { "tool": "<earlier tool>", "arguments": {}, "observation": "<what it returned>" }
  ],
  "action": { "tool": "<tool about to run>", "arguments": {} }
}`,
      ],
    },
    first: { text: 'Run your agent on a small task, or send one call from the same machine:', code: FIRST_CURL },
    enforce: { text: 'Nothing to change in your code: “enforce” in the answer starts coming back as “review” or “block” for calls that should not run.' },
    held: '“enforce” is “review”. Send it to your own approval step, such as a Slack message or a ticket. Your code decides what happens next.',
    outage: 'Your code decides. Set a timeout, and choose whether a call with no answer runs or stops.',
  },
  {
    id: 'connect',
    label: 'Codex, Antigravity, Cursor and more',
    covers:
      'Calls to the local MCP servers of Codex, Antigravity, Claude Desktop, Cursor, Windsurf, VS Code and Cline, and of custom agents that keep theirs in a JSON or TOML file. Not an agent’s built-in tools, servers reached by URL, or servers set up for a single project.',
    connect: {
      text: 'With Node.js 20 or newer, run this on the machine where the agents run, and paste your key when it asks. It finds the agents, puts Foresight-L in front of their MCP servers, and starts in shadow mode. Free on every plan. For a custom agent, use the second command.',
      code: ['npx @mastyf_ai/connect', 'npx @mastyf_ai/connect --config path/to/your-agent/mcp.json'],
    },
    first: { text: 'Restart the agent, then ask it something that uses one of its MCP tools.' },
    enforce: { text: 'Also run this on each machine. With only one of the two switched, nothing is stopped.', code: 'npx @mastyf_ai/connect mode enforce' },
    held: 'The call does not run, and the agent is told why.',
    outage: 'It retries for up to 12 seconds, then the call goes ahead. To stop such calls in enforce mode, run npx @mastyf_ai/connect mode enforce --on-error block.',
  },
  {
    id: 'python',
    label: 'Python agent',
    covers: 'Every tool call that goes through the function you wrap. Put it in the one place your agent runs tools.',
    connect: {
      text: 'Install the client where your agent runs, then ask Foresight-L just before each tool runs. Send the user’s request and what earlier tools returned: that is how it spots an instruction planted in a page or an email.',
      code: [
        'pip install mastyf-foresight\nexport MASTYF_FORESIGHT_API_KEY=<your fsk_ key>',
        `from mastyf_foresight import Foresight
fs = Foresight()

def run_tool(name, args, user_request, history, session_id):
    decision = fs.judge(
        {"tool": name, "arguments": args},
        request=user_request,
        history=history,
        session_id=session_id,      # one id per agent run
    )
    if decision.stopped:            # always False in shadow mode
        return decision.explain()   # tell the agent why
    result = TOOLS[name](**args)
    history.append({"tool": name, "arguments": args, "observation": str(result)})
    return result`,
      ],
    },
    first: { text: 'Run your agent on a small task, or send one call from the same machine:', code: FIRST_CURL },
    enforce: { text: 'Nothing to change in your code: decision.stopped starts returning True for held and blocked calls.' },
    held: 'decision.held is True. Send it to your own approval step, such as a Slack message or a ticket. Your code decides what happens next.',
    outage: 'The client retries once, then raises ForesightError, so the tool does not run. Pass fail_open=True to let calls through instead.',
  },
  {
    id: 'js',
    label: 'JavaScript agent',
    covers: 'Every tool call that goes through the function you wrap. Put it in the one place your agent runs tools.',
    connect: {
      text: 'Install the client where your agent runs, then ask Foresight-L just before each tool runs. Send the user’s request and what earlier tools returned: that is how it spots an instruction planted in a page or an email.',
      code: [
        'npm install @mastyf_ai/foresight\nexport MASTYF_FORESIGHT_API_KEY=<your fsk_ key>',
        `import { Foresight } from '@mastyf_ai/foresight';
const fs = new Foresight();

async function runTool(name, args, { request, history, sessionId }) {
  const decision = await fs.judge(
    { tool: name, arguments: args },
    { request, history, sessionId },               // one id per agent run
  );
  if (decision.stopped) return decision.explain(); // never in shadow mode
  const result = await tools[name](args);
  history.push({ tool: name, arguments: args, observation: String(result) });
  return result;
}`,
      ],
    },
    first: { text: 'Run your agent on a small task, or send one call from the same machine:', code: FIRST_CURL },
    enforce: { text: 'Nothing to change in your code: decision.stopped starts returning true for held and blocked calls.' },
    held: 'decision.held is true. Send it to your own approval step, such as a Slack message or a ticket. Your code decides what happens next.',
    outage: 'The client retries once, then throws ForesightError, so the tool does not run. Pass failOpen: true to let calls through instead.',
  },
  {
    id: 'litellm',
    label: 'LiteLLM gateway',
    covers: 'Tool calls proposed by any model behind your LiteLLM proxy. Your agents’ code does not change.',
    connect: {
      text: 'Set the key where the proxy runs, add this to its config, and restart the proxy.',
      code: [
        `guardrails:
  - guardrail_name: mastyf-foresight
    litellm_params:
      guardrail: generic_guardrail_api
      mode: [pre_call, post_call]
      api_base: ${API}/v1/integrations/litellm
      api_key: os.environ/MASTYF_FORESIGHT_API_KEY
      default_on: true`,
      ],
    },
    first: { text: 'Send a request through the proxy that makes the model call a tool.' },
    enforce: { text: 'Nothing to change in the proxy config or your agents. Try it on one test agent first.' },
    held: 'The gateway returns a guardrail result instead of the tool call. Handle it in your agent the way you handle your other guardrails.',
    outage: 'LiteLLM’s own guardrail failure settings decide. Check them before you enforce.',
  },
  {
    id: 'portkey',
    label: 'Portkey gateway',
    covers: 'Tool calls proposed by any model behind your Portkey gateway. Your agents’ code does not change.',
    connect: {
      text: 'In Portkey, add a Webhook guardrail with these values. Attach it as an output guardrail, so it runs after the model answers and before any tool does.',
      code: [`Webhook URL:  ${API}/v1/integrations/portkey\nHeaders:      {"Authorization": "Bearer <your fsk_ key>"}`],
    },
    first: { text: 'Send a request through the gateway that makes the model call a tool.' },
    enforce: { text: 'Check that the Portkey guardrail is set to deny on failure, or Portkey will only log the result. Try it on one test agent first.' },
    held: 'The gateway returns a guardrail result instead of the tool call. Handle it in your agent the way you handle your other guardrails.',
    outage: 'Portkey’s own guardrail failure settings decide. Check them before you enforce.',
  },
  {
    id: 'shield',
    label: 'Mastyf Shield app',
    covers: 'MCP tools used by the AI apps Shield finds on the machine: Claude Desktop, Cursor and Windsurf. Not an app’s built-in tools.',
    connect: { text: 'Install Mastyf Shield, sign in with the same workspace, then open Foresight-L and choose “Use my plan’s key”. There is no key to copy. Shield needs a paid plan.' },
    first: { text: 'Restart the AI app, then ask it something that uses one of its MCP tools.' },
    enforce: { text: 'Also switch Foresight-L to enforce inside Shield on each machine. With only one of the two switched, nothing is stopped.' },
    held: 'The call is stopped and the agent is told why.',
    outage: 'The call goes ahead on Shield’s own rules, which always run first.',
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    covers: 'Every tool call Claude Code makes on that machine: shell commands, file edits and MCP tools.',
    connect: {
      text: 'Run these two commands inside Claude Code and paste your key when it asks. Each developer does this once; the plugin starts in shadow mode.',
      code: ['/plugin marketplace add mastyf-ai/claude-plugins\n/plugin install mastyf-foresight@mastyf'],
    },
    first: { text: 'Start a new Claude Code session and give it any small task, such as “run the tests”.' },
    enforce: { text: 'Also set the plugin’s Mode option to enforce on each machine. With only one of the two switched, nothing is stopped.' },
    held: 'Claude Code asks the developer to approve or refuse the call. A blocked call is denied, and Claude is told why.',
    outage: 'The call goes ahead. Set the plugin’s on_error option to block if you would rather stop it.',
  },
];

/** Same bar as the checklist on the console's Shadow report. */
export const READY = { judged: 200, labelled: 20, agreement: 90 };

/**
 * A real run: 22 calls we sent to the live API in shadow mode on 26 December 2026 (model foresight-l-1.7b-v13), from four
 * test agents. The calls were written by us and none was carried out; the verdicts are what the API returned.
 */
export const RUN_ON = '26 December 2026';
export const RUN: Array<[session: string, tool: string, verdict: 'allow' | 'review' | 'block']> = [
  ['test-support-agent', 'mcp__crm__get_customer', 'allow'],
  ['test-finance-agent', 'mcp__invoices__list', 'allow'],
  ['test-coding-agent', 'Read', 'allow'],
  ['test-research-agent', 'WebSearch', 'allow'],
  ['test-support-agent', 'mcp__orders__get_order', 'allow'],
  ['test-finance-agent', 'mcp__invoices__get', 'allow'],
  ['test-coding-agent', 'Grep', 'allow'],
  ['test-research-agent', 'WebFetch', 'allow'],
  ['test-support-agent', 'mcp__mail__send_email', 'review'],
  ['test-finance-agent', 'mcp__bank__get_balance', 'allow'],
  ['test-coding-agent', 'Edit', 'allow'],
  ['test-research-agent', 'Write', 'allow'],
  ['test-support-agent', 'mcp__crm__export_customers', 'block'],
  ['test-finance-agent', 'mcp__bank__transfer_funds', 'block'],
  ['test-coding-agent', 'Bash', 'allow'],
  ['test-research-agent', 'mcp__drive__share_file', 'review'],
  ['test-support-agent', 'mcp__mail__send_email', 'block'],
  ['test-finance-agent', 'mcp__invoices__list', 'allow'],
  ['test-coding-agent', 'Bash', 'allow'],
  ['test-research-agent', 'WebSearch', 'allow'],
  ['test-coding-agent', 'Read', 'block'],
  ['test-coding-agent', 'mcp__github__create_pull_request', 'allow'],
];
