# @mastyf_ai/connect

Puts [Mastyf Foresight-L](https://www.mastyf.ai/foresight) in front of the MCP servers of the AI agents on your machine. Before an agent's tool call runs, Foresight-L judges what it would do and allows it, holds it or blocks it. It starts in **shadow mode**: calls are judged and recorded, and nothing is blocked.

```bash
npx @mastyf_ai/connect
```

You need Node.js 20 or newer and a Foresight-L key, [free to start](https://www.mastyf.ai/dashboard/foresight/setup). Paste the key when asked, or set `MASTYF_FORESIGHT_API_KEY`. Then restart your agents; decisions appear on [your dashboard](https://www.mastyf.ai/dashboard/foresight).

## Agents it finds

| Agent | Name for `--only` |
|---|---|
| Codex | `codex` |
| Antigravity (app, IDE and CLI) | `antigravity`, and `antigravity-app`, `antigravity-ide`, `antigravity-cli` for older configs |
| Claude Desktop | `claude-desktop` |
| Cursor | `cursor` |
| Windsurf | `windsurf` |
| VS Code | `vscode` |
| Cline | `cline` |
| Claude Code | `claude-code` |
| A custom agent | add `--config path/to/its/mcp.json` (JSON or TOML) |

For Claude Code, the [plugin](https://github.com/mastyf-ai/claude-plugins) covers more, including shell commands and file edits. Use one or the other: with both, each MCP call is judged and counted twice.

## Commands

| Command | What it does |
|---|---|
| `npx @mastyf_ai/connect --dry-run` | Shows what would change, and changes nothing |
| `npx @mastyf_ai/connect --only codex,cursor` | Connects those agents only |
| `npx @mastyf_ai/connect status` | What is connected, the mode, and this month's usage |
| `npx @mastyf_ai/connect mode enforce` | Stops calls Foresight-L blocks or holds |
| `npx @mastyf_ai/connect disconnect` | Puts every agent back as it was and removes the saved key |

If you replace your key, run `npx @mastyf_ai/connect` again and paste the new one. Connected agents use it from their next call, and your mode stays as it was.

To stop calls, a workspace admin must also switch enforcement on in the [Shadow report](https://www.mastyf.ai/dashboard/foresight/shadow). With only one of the two on, nothing is stopped.

## What it does not cover

- **Built-in tools**, such as an agent's own shell or file editor. Only calls to MCP servers pass through here.
- **Servers reached by URL**, servers set for a single project, and entries with variables only the agent can fill in. They are listed when you connect, and left as they are.
- **Custom agents whose tools live in their own code.** Call Foresight-L from the [Python](https://pypi.org/project/mastyf-foresight/) or [JavaScript](https://www.npmjs.com/package/@mastyf_ai/foresight) client instead.
- **Your request to the agent.** MCP does not pass it on, so Foresight-L judges the call from the call itself and the earlier calls and results.

## When Foresight-L cannot answer

Rate limits and short outages are retried for up to 12 seconds. After that the call runs unchecked, and so do calls made once your monthly allowance is used up. In enforce mode you can stop them instead: `npx @mastyf_ai/connect mode enforce --on-error block`.

A call Foresight-L turns down, for example because it is too large, is always stopped in enforce mode.

## What is sent, and what is changed

Each check sends the tool's name, description and arguments, plus the last 12 calls to that server with the start of what each returned, to `https://api.mastyf.ai`. See the [privacy policy](https://www.mastyf.ai/privacy).

On your machine, each local server entry in an agent's MCP config is pointed at this program. The originals, your key and a copy of the program are kept in `~/.mastyf-ai/foresight-connect`, readable only by you on macOS and Linux.

AGPL-3.0-only.
