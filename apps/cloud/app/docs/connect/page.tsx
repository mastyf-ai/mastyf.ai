import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Download } from 'lucide-react';
import { DocCode } from '@/components/docs/DocCode';
import { DocPage, DocSection } from '@/components/docs/DocPage';

export const metadata: Metadata = {
  title: 'Connect your agent — Mastyf docs',
  description:
    'Put Mastyf between your agent and its tools: Claude Desktop, Cursor, Windsurf, Cline, Mastra, LangChain, the OpenAI Agents SDK, or your own code calling the Claude or OpenAI API.',
};

const INSTALL_JS = 'npm install @mastyf_ai/guard';
const INSTALL_PY = 'pip install mastyf-ai';
const TRY_IT = `npx @mastyf_ai/check test read_file '{"path":"/etc/passwd"}'
# "decision": "block", "rule": "semantic-path-guard"  (exit code 2)`;

const MCP_BEFORE = `"filesystem": {
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/Users/me/projects"]
}`;

const MCP_AFTER = `"filesystem": {
  "command": "npx",
  "args": [
    "-y", "@mastyf_ai/check", "proxy", "--",
    "npx", "-y", "@modelcontextprotocol/server-filesystem", "/Users/me/projects"
  ]
}`;

const OPENAI_TS = `import { Agent, tool } from '@openai/agents';
import { guardTools } from '@mastyf_ai/guard/openai-agents';

const readFileTool = tool({ name: 'read_file', description: 'Read a project file', parameters, execute });

const agent = new Agent({ name: 'helper', tools: guardTools([search, readFileTool]) });`;

const OPENAI_PY = `from agents import Agent
from mastyf_ai.openai_agents import guard_function_tools

agent = Agent(name="helper", tools=guard_function_tools([search, read_file]))`;

const LANGCHAIN_TS = `import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { guardTools } from '@mastyf_ai/guard/langchain';

const agent = createReactAgent({ llm, tools: guardTools([search, readFile]) });`;

const LANGCHAIN_PY = `from langchain.agents import create_agent
from mastyf_ai.middleware import MastyfMiddleware

agent = create_agent(model, tools=[search, read_file], middleware=[MastyfMiddleware()])`;

const MASTRA_TS = `import { Agent } from '@mastra/core/agent';
import { guardTools } from '@mastyf_ai/guard/mastra';

const agent = new Agent({ name: 'helper', model, tools: guardTools({ search, readFile }) });`;

const CUSTOM_TS = `import Anthropic from '@anthropic-ai/sdk';
import { createGuard, isBlocked, modelMessage } from '@mastyf_ai/guard';

const anthropic = new Anthropic();
const guard = createGuard(); // one guard per agent run

const message = await anthropic.messages.create({ model, max_tokens: 1024, tools, messages });

const results = [];
for (const block of message.content) {
  if (block.type !== 'tool_use') continue;
  const before = await guard.checkCall(block.name, block.input);
  if (isBlocked(before)) {
    results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: modelMessage(before) });
    continue;
  }
  const output = await runTool(block.name, block.input);
  const after = await guard.checkResult(block.name, output, block.input);
  results.push({
    type: 'tool_result',
    tool_use_id: block.id,
    is_error: isBlocked(after),
    content: isBlocked(after) ? modelMessage(after) : after.decision === 'redact' ? after.result : output,
  });
}
// Send results back to Claude as the next user message.`;

const CUSTOM_PY = `import json
from openai import OpenAI
from mastyf_ai import Guard

client = OpenAI()
guard = Guard()  # one guard per agent run

response = client.chat.completions.create(model=model, messages=messages, tools=tools)

for call in response.choices[0].message.tool_calls or []:
    args = json.loads(call.function.arguments)
    before = guard.check_call(call.function.name, args)
    if before.blocked:
        content = before.model_message()
    else:
        output = run_tool(call.function.name, args)
        after = guard.check_result(call.function.name, output, args)
        content = after.model_message() if after.blocked else (after.result if after.decision == "redact" else output)
    messages.append({"role": "tool", "tool_call_id": call.id, "content": content})`;

const SERVE = `npx @mastyf_ai/check serve
# mastyf-check 0.1.1 listening on http://127.0.0.1:4100 (free tier, 19 rules)`;

const CHECK_REQUEST = `POST http://127.0.0.1:4100/v1/check/call
Authorization: Bearer <token>
Content-Type: application/json

{ "tool": "delete_file", "server": "my-agent", "arguments": { "path": "/etc/passwd" } }

→ { "decision": "block", "layer": "policy", "rule": "semantic-path-guard",
    "reason": "Sensitive path blocked: /etc/passwd", "id": "…" }

POST http://127.0.0.1:4100/v1/check/result
{ "tool": "fetch_page", "server": "my-agent", "result": "<what the tool returned>" }

→ { "decision": "allow" | "block" | "redact", "result": "<cleaned text, when redact>", … }`;

const POLICY = `# Start from the default rules, then edit the copy
cp node_modules/@mastyf_ai/check/check-default-policy.yaml ./mastyf-policy.yaml
npx @mastyf_ai/check serve --policy ./mastyf-policy.yaml`;

export default function ConnectYourAgentPage() {
  return (
    <DocPage
      slug="connect"
      lead="Mastyf sits between your agent and the tools it uses. Pick how your agent gets its tools and follow that section; the rest of the page doesn’t apply to you."
    >
      <DocSection id="how-it-connects" title="How it connects">
        <p>
          Mastyf doesn&rsquo;t sit next to the AI model. It sits between the agent and its tools. Whether the agent runs
          on Claude, GPT or a local model, every time it tries to <em>do</em> something (read a file, query a database,
          call an API), Mastyf checks that call first, and checks what the tool sends back before the model reads it.
        </p>
        <dl className="doc-list">
          <div>
            <dt>1. Your agent</dt>
            <dd>Any model and any framework. It asks to call a tool with some arguments.</dd>
          </div>
          <div>
            <dt>2. Mastyf&rsquo;s checks</dt>
            <dd>
              Blocked paths, secret and data-leak patterns, shell and injection patterns, and hidden instructions in
              tool results. In the free tier they run on your own machine, and nothing is sent to Mastyf.
            </dd>
          </div>
          <div>
            <dt>3. Your tools</dt>
            <dd>MCP servers, APIs, databases, files. They only see calls the checks allowed.</dd>
          </div>
        </dl>
      </DocSection>

      <DocSection id="supported-clients" title="Supported clients">
        <p>Find your agent below; the link takes you to its section.</p>
        <div className="table-scroll doc-block">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Your agent</th>
                <th scope="col">How it connects</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Claude Desktop, Cursor, Windsurf, Cline</td>
                <td>
                  <a href="#desktop-apps">Start each MCP server through the check proxy</a>, or let the{' '}
                  <a href="#shield">Shield app</a> do it
                </td>
              </tr>
              <tr>
                <td>An agent built with the OpenAI Agents SDK</td>
                <td>
                  <a href="#openai-agents">Wrap its tools</a> (TypeScript or Python)
                </td>
              </tr>
              <tr>
                <td>A LangChain or LangGraph agent</td>
                <td>
                  <a href="#langchain">Wrap its tools or add the middleware</a> (TypeScript or Python)
                </td>
              </tr>
              <tr>
                <td>A Mastra agent</td>
                <td>
                  <a href="#mastra">Wrap its tools</a>
                </td>
              </tr>
              <tr>
                <td>Your own code calling the Claude or OpenAI API</td>
                <td>
                  <a href="#custom-agent">Check each call and result</a> with the library, or over HTTP from any language
                </td>
              </tr>
              <tr>
                <td>Any other MCP client using stdio</td>
                <td>
                  <a href="#desktop-apps">The check proxy</a>, the same way as the desktop apps
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </DocSection>

      <DocSection id="install" title="Install">
        <p>
          The free packages are on npm and PyPI. The libraries start Mastyf&rsquo;s checks on your machine the first time
          they&rsquo;re needed and stop them when your program ends; there is nothing else to run. The JavaScript
          packages need Node.js 20 or newer.
        </p>
        <DocCode code={INSTALL_JS} label="JavaScript and TypeScript" />
        <DocCode code={INSTALL_PY} label="Python" />
        <p>To see a check work before you change any code:</p>
        <DocCode code={TRY_IT} label="Check one call from the terminal" />
        <p className="doc-note">
          Only the free packages are on npm: <code>@mastyf_ai/guard</code> (the library, MIT) and{' '}
          <code>@mastyf_ai/check</code> (the checks, AGPL-3.0). The old <code>@mastyf_ai/server</code> gateway and the{' '}
          <code>@mastyf_ai/langchain-middleware</code> and <code>@mastyf_ai/openai-agents-middleware</code> packages are
          deprecated; use <code>@mastyf_ai/guard</code> instead.
        </p>
      </DocSection>

      <DocSection id="desktop-apps" title="Claude Desktop, Cursor, Windsurf, Cline">
        <p>
          These apps get their tools from MCP servers listed in a config file. Put{' '}
          <code>npx -y @mastyf_ai/check proxy --</code> in front of each server&rsquo;s command. The proxy starts the real
          server, checks every tool call before it reaches the server and every result before it reaches the app. A
          blocked call never reaches the server; the app is told &ldquo;Blocked by Mastyf&rdquo; and which check stopped
          it.
        </p>
        <div className="doc-columns">
          <div>
            <h3>Before</h3>
            <DocCode code={MCP_BEFORE} label="Server entry before" />
          </div>
          <div>
            <h3>After</h3>
            <DocCode code={MCP_AFTER} label="Server entry after" />
          </div>
        </div>
        <p>
          Keep the server&rsquo;s <code>env</code> block as it was; the proxy passes it on. Then{' '}
          <strong>restart the app</strong>.
        </p>
        <div className="table-scroll doc-block">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">App</th>
                <th scope="col">Config file</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Claude Desktop (macOS)</td>
                <td>
                  <code>~/Library/Application Support/Claude/claude_desktop_config.json</code>
                </td>
              </tr>
              <tr>
                <td>Claude Desktop (Windows)</td>
                <td>
                  <code>%APPDATA%\Claude\claude_desktop_config.json</code>
                </td>
              </tr>
              <tr>
                <td>Claude Desktop (Linux)</td>
                <td>
                  <code>~/.config/Claude/claude_desktop_config.json</code>
                </td>
              </tr>
              <tr>
                <td>Cursor</td>
                <td>
                  <code>~/.cursor/mcp.json</code>
                </td>
              </tr>
              <tr>
                <td>Windsurf</td>
                <td>
                  <code>~/.windsurf/mcp.json</code>
                </td>
              </tr>
              <tr>
                <td>Cline</td>
                <td>
                  <code>~/.config/cline/mcp_config.json</code>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="doc-note">
          To undo, put the server&rsquo;s original <code>command</code> and <code>args</code> back and restart the app.
        </p>
      </DocSection>

      <DocSection id="shield" title="Shield desktop app">
        <p>
          The no-terminal option, and the paid one. Shield finds Claude Code, Cursor and VS Code on your Windows machine
          and protects them with no config changes, adds Mastyf&rsquo;s paid checks, and shows what was blocked in your
          dashboard. Activate it with the license key from your dashboard.
        </p>
        <div className="btn-row">
          <Link href="/download" className="btn btn-primary btn-sm">
            <Download size={13} strokeWidth={2} aria-hidden="true" />
            Download Shield
          </Link>
          <Link href="/docs/shield" className="link-icon">
            How Shield works
            <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </DocSection>

      <DocSection id="openai-agents" title="OpenAI Agents SDK">
        <p>
          Wrap the agent&rsquo;s tools. Each call is checked before the tool runs, and each result before the model reads
          it.
        </p>
        <h3>TypeScript</h3>
        <DocCode code={OPENAI_TS} label="OpenAI Agents SDK, TypeScript" />
        <h3>Python</h3>
        <DocCode code={OPENAI_PY} label="OpenAI Agents SDK, Python" />
        <p className="doc-note">
          Hosted tools (web search, file search, code interpreter) run on OpenAI&rsquo;s servers, where no local check can
          reach them; they&rsquo;re passed through unchanged with a warning. Shell, computer and apply-patch tools run on
          your machine but can&rsquo;t be checked yet, so <code>guardTools()</code> refuses them rather than letting them
          through silently.
        </p>
      </DocSection>

      <DocSection id="langchain" title="LangChain and LangGraph">
        <h3>TypeScript</h3>
        <DocCode code={LANGCHAIN_TS} label="LangChain.js and LangGraph.js" />
        <h3>Python</h3>
        <DocCode code={LANGCHAIN_PY} label="LangChain 1.x agent" />
        <p className="doc-note">
          With LangChain 0.3, or to guard only some tools, wrap the tools instead:{' '}
          <code>from mastyf_ai.langchain import guard_tools</code>. A blocked call is reported back to the model as the
          tool&rsquo;s result, so the agent can try something else.
        </p>
      </DocSection>

      <DocSection id="mastra" title="Mastra">
        <DocCode code={MASTRA_TS} label="Mastra" />
      </DocSection>

      <DocSection id="custom-agent" title="Your own agent">
        <p>
          If you wrote the tool-calling loop yourself against the Claude or OpenAI API, check each call before you run
          it and each result before you give it to the model. Tell the model when something was blocked, so it can
          choose another approach. The message names the check that stopped it, never the text that was matched.
        </p>
        <h3>Claude (TypeScript)</h3>
        <DocCode code={CUSTOM_TS} label="Claude tool loop with Mastyf" />
        <h3>OpenAI (Python)</h3>
        <DocCode code={CUSTOM_PY} label="OpenAI tool loop with Mastyf" />
        <h3>Any other language</h3>
        <p>
          Run the check service and ask it over HTTP. It listens only on <code>127.0.0.1</code>. The token is in{' '}
          <code>~/.mastyf/check/token</code> (Windows: <code>%APPDATA%\Mastyf\check\token</code>), or set your own of at
          least 32 characters in <code>MASTYF_CHECK_TOKEN</code>.
        </p>
        <DocCode code={SERVE} label="Start the check service" />
        <DocCode code={CHECK_REQUEST} label="The check requests and responses" />
        <p className="doc-note">
          Send the tool&rsquo;s arguments as <code>arguments</code>; rules about paths, shell commands, injected text and
          secrets only fire when they can see them. Run only on <code>&quot;allow&quot;</code>, and give the model the
          cleaned <code>result</code> on <code>&quot;redact&quot;</code>.
        </p>
      </DocSection>

      <DocSection id="policy" title="Change the rules">
        <p>
          The free checks come with a default policy. To change it, copy it, edit the copy and pass it with{' '}
          <code>--policy</code> to <code>serve</code>, <code>proxy</code> or <code>test</code>. Your file replaces the
          default, so start from the copy rather than an empty file.
        </p>
        <DocCode code={POLICY} label="Use your own policy" />
      </DocSection>

      <DocSection id="dashboard" title="See it in your dashboard">
        <p>
          The free tier keeps everything on your machine, so there&rsquo;s nothing to see on mastyf.ai. With a paid plan,
          install Shield on the same computer: the libraries find it on their own, with no change to your code, and your
          agent&rsquo;s calls are checked by Shield and appear in your dashboard under the agent&rsquo;s name. Set the
          name with <code>createGuard({'{'} agent: &apos;billing-bot&apos; {'}'})</code>,{' '}
          <code>Guard(agent=&quot;billing-bot&quot;)</code> or <code>MASTYF_AI_AGENT</code>. The libraries only talk to Shield on 127.0.0.1, and only after Shield proves
          it holds the key in its own file.
        </p>
      </DocSection>

      <DocSection id="failure" title="If the checks can’t run">
        <p>Mastyf is a security control, so when it can&rsquo;t decide, the default is to block.</p>
        <ul className="doc-bullets">
          <li>
            <strong>The libraries</strong>: a call fails with <code>MastyfUnavailableError</code> (Python:{' '}
            <code>MastyfUnavailable</code>) instead of running unchecked. To let calls through with a warning instead,
            use <code>createGuard({'{'} onUnavailable: &apos;allow&apos; {'}'})</code> or{' '}
            <code>Guard(on_unavailable=&quot;allow&quot;)</code>. An input the check refuses, for example one too large
            to check, is always blocked.
          </li>
          <li>
            <strong>The MCP proxy</strong> starts the real server itself, so if the proxy stops, that server&rsquo;s
            tools stop with it.
          </li>
          <li>
            <strong>Your own agent over HTTP</strong>: treat a network error or anything but <code>&quot;allow&quot;</code>{' '}
            or <code>&quot;redact&quot;</code> as a block.
          </li>
        </ul>
      </DocSection>
    </DocPage>
  );
}
