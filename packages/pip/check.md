# mastyf-check

Mastyf's free rules for an agent's tool calls and tool results, run on your own machine. Nothing is sent to Mastyf.

```bash
pip install mastyf-check
```

You don't need Node.js: pip installs the copy this program runs on (about 60 MB to download).

| Command | What it does |
|---|---|
| `mastyf-check test <tool> '<json arguments>'` | Checks one call; exit code 2 when it is blocked |
| `mastyf-check proxy -- <command> [args...]` | Puts the checks in front of one MCP server |
| `mastyf-check serve` | Starts the check service for agents in any language |
| `mastyf-check init-copilot` | Writes hooks for GitHub Copilot's coding agent |

Building an agent in Python? [`mastyf-ai`](https://pypi.org/project/mastyf-ai/) adds the same checks to LangChain, LangGraph and the OpenAI Agents SDK, and starts this program for you.

This is the same program as [`@mastyf_ai/check`](https://www.npmjs.com/package/@mastyf_ai/check) on npm. All options are in the [full guide](https://github.com/mastyf-ai/mastyf.ai/tree/main/packages/check). AGPL-3.0-only.
