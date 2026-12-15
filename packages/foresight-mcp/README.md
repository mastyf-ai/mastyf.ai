# Mastyf Foresight-L MCP server

Ask **Foresight-L** before your agent acts. Foresight-L is a 1.7B action-judging model: give it the user's request, what the agent has done and seen so far, and the tool call it is about to make, and it answers **allow**, **review** (ask a person) or **block**, with a risk level, short reasons and a signed receipt. About 0.1 s per decision.

> **Advisory, not enforcement.** An agent can choose to skip a tool. To *enforce* decisions, put Foresight-L in front of tool execution: the [SDKs](https://www.npmjs.com/package/@mastyf_ai/foresight), a LiteLLM or Portkey guardrail, or Mastyf Shield.

## Tools
- `judge_action`: judges one proposed tool call (`request`, `action`, optional `history` with tool results, `tools`, `profile`).
- `foresight_usage`: decisions used and remaining this month.

## Setup
Get an API key at https://www.mastyf.ai/foresight#api, then add the server to your MCP client:

```json
{
  "mcpServers": {
    "foresight": {
      "command": "npx",
      "args": ["-y", "@mastyf_ai/foresight-mcp"],
      "env": { "MASTYF_FORESIGHT_API_KEY": "fsk_..." }
    }
  }
}
```

## Try the API
Every endpoint is in the [public Postman collection](https://www.postman.com/mastyf-support-4506682/mastyf/collection/bofr8ks/mastyf-foresight-l-api).

## What it is good and not good at
Measured results and known gaps (including MCP tool-description poisoning and harm the user asks for) are published at https://www.mastyf.ai/foresight#gaps.

MIT licence.
