# mastyf-foresight-mcp

An MCP server that lets an agent ask [Mastyf Foresight-L](https://www.mastyf.ai/foresight) about a tool call before making it. The answer is **allow**, **review** (ask a person) or **block**, with a risk level and short reasons.

> **Advisory, not enforcement.** An agent can choose not to ask. To have every MCP call checked, use [`mastyf-connect`](https://pypi.org/project/mastyf-connect/); inside your own agent, use the [Python client](https://pypi.org/project/mastyf-foresight/).

Get a key at https://www.mastyf.ai/foresight#api, then add the server to your MCP client:

```json
{
  "mcpServers": {
    "foresight": {
      "command": "uvx",
      "args": ["mastyf-foresight-mcp"],
      "env": { "MASTYF_FORESIGHT_API_KEY": "fsk_..." }
    }
  }
}
```

Or run `pip install mastyf-foresight-mcp` and use `"command": "mastyf-foresight-mcp"` with no `args`. You don't need Node.js: pip installs the copy this server runs on (about 60 MB to download).

Tools: `judge_action` judges one proposed call, and `foresight_usage` shows the decisions used this month.

This is the same server as [`@mastyf_ai/foresight-mcp`](https://www.npmjs.com/package/@mastyf_ai/foresight-mcp) on npm. MIT licence.
