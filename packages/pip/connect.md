# mastyf-connect

Puts [Mastyf Foresight-L](https://www.mastyf.ai/foresight) in front of the MCP servers of the AI agents on your machine. Before an agent's tool call runs, Foresight-L judges what it would do and allows it, holds it or blocks it. It starts in **shadow mode**: calls are judged and recorded, and nothing is blocked.

```bash
pip install mastyf-connect
mastyf-connect
```

Or, without installing: `uvx mastyf-connect` or `pipx run mastyf-connect`. You don't need Node.js: pip installs the copy this program runs on (about 60 MB to download).

You need a Foresight-L key, [free to start](https://www.mastyf.ai/dashboard/foresight/setup). Paste it when asked, or set `MASTYF_FORESIGHT_API_KEY`. Then restart your agents; decisions appear on [your dashboard](https://www.mastyf.ai/dashboard/foresight).

It finds Codex, Antigravity, Claude Desktop, Cursor, Windsurf, VS Code, Cline and Claude Code. For a custom agent, add `--config path/to/its/mcp.json` (JSON or TOML).

| Command | What it does |
|---|---|
| `mastyf-connect --dry-run` | Shows what would change, and changes nothing |
| `mastyf-connect --only codex,cursor` | Connects those agents only |
| `mastyf-connect status` | What is connected, the mode, and this month's usage |
| `mastyf-connect mode enforce` | Stops calls Foresight-L blocks or holds, once a workspace admin has also [switched enforcement on](https://www.mastyf.ai/dashboard/foresight/shadow) |
| `mastyf-connect disconnect` | Puts every agent back as it was and removes the saved key |

Run `disconnect` before you uninstall the package. Agents keep working if you forget, because they use their own copy of the program and of Node.js in `~/.mastyf-ai`.

**Not covered:** an agent's built-in tools, servers reached by URL, servers set for a single project, and custom agents whose tools live in their own code. For those, use the [Python client](https://pypi.org/project/mastyf-foresight/).

**If Foresight-L cannot answer** within 12 seconds, or your monthly allowance is used up, the call runs unchecked. In enforce mode, `mastyf-connect mode enforce --on-error block` stops it instead.

This is the same program as [`@mastyf_ai/connect`](https://www.npmjs.com/package/@mastyf_ai/connect) on npm, where the [full guide](https://github.com/mastyf-ai/mastyf.ai/tree/main/packages/connect) lists what is sent and what is changed. AGPL-3.0-only.
