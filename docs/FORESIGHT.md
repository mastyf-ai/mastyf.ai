# Foresight-L consequence checks

Mastyf's local layers (policy, pre-guard, hooks, semantic gates) decide most tool calls on your machine.
**Foresight-L** adds one more check after all of them have allowed a call. Mastyf's hosted model predicts what the call is likely to do (move money, grant access, delete data, send secrets outside) and whether it should run. It catches harmful actions that look ordinary as text.

Developer Pro includes 5,000 decisions a month and Team 1,000,000; Enterprise has no monthly limit. Every plan can run in shadow mode (show what it would stop) or enforce mode (block it); new keys start in shadow mode.

When a month's decisions run out, calls continue with Mastyf's local checks only, even with `MASTYF_FORESIGHT_FAIL=closed`, until the next month. `mastyf-ai foresight status`, Shield and the dashboard warn at 80% and when it runs out. Your key is on the **Foresight-L** page of the mastyf.ai dashboard as soon as the workspace is on a paid plan.

## Off by default

Nothing is sent until a key is set. When it is on, each checked call sends:

- the tool name and its arguments;
- the tool description, if known;
- the earlier allowed calls in the same session.

Mastyf stores decision metadata (time, tool name, verdict), not arguments, unless your plan includes managed adaptation and you opt in. Every decision comes back with a signed, hash-chained receipt. The receipt commits to the input by salted hash only.

## Turn it on

| Where | How |
|---|---|
| Mastyf Shield | **Agents → Foresight-L…** → *Use my plan's key*. Start in shadow mode, then switch to enforce. |
| Open-source CLI | `mastyf-ai login --key <workspace key>`, then `mastyf-ai foresight connect`, then restart your agents. |
| Anything else | `POST https://api.mastyf.ai/v1/judge` with `Authorization: Bearer fsk_…` before each tool call. |

```bash
mastyf-ai foresight connect            # shadow mode: logs verdicts, never blocks
mastyf-ai foresight status             # mode, and this month's usage
mastyf-ai foresight mode enforce       # stop what Foresight-L blocks
mastyf-ai foresight off                # remove the key from this machine
```

Foresight-L sees the calls that go through a Mastyf proxy, and `mastyf-ai connect` puts one in front of the local MCP servers of each agent it finds:

| Agent | Found by itself |
|---|---|
| Claude Desktop, Claude Code, Cursor, Windsurf, Cline, VS Code | Yes |
| Codex (`~/.codex/config.toml`) | Yes |
| Antigravity app, IDE and CLI (`~/.gemini/config/mcp_config.json` and the older per-app files) | Yes |
| A custom agent with an MCP config file | Name the file: `mastyf-ai connect --config ./my-agent/mcp.json` (JSON or TOML) |
| A custom agent whose tools are in its own code | No: call Foresight-L from the Python or JavaScript SDK before each tool call |

`connect` does not cover servers reached by URL, or an agent's built-in tools such as its shell. Project configs (`.mcp.json`, `.codex/config.toml` and similar) in the current folder are pointed out but not changed, because they are often shared through git. `mastyf-ai disconnect` undoes everything.

The key is saved in `~/.mastyf-ai/foresight.json` (mode 0600). Every Mastyf proxy on the machine reads that file, including the ones Shield puts in front of your agents. Environment variables override it:

| Variable | Default | Meaning |
|---|---|---|
| `MASTYF_FORESIGHT_KEY` | (none, so off) | API key |
| `MASTYF_FORESIGHT_MODE` | `shadow` | `shadow` only logs; `enforce` stops calls Foresight-L blocks |
| `MASTYF_FORESIGHT_PROFILE` | `mcp` | `mcp`, `api` (REST/SaaS) or `system` (shell, git, identity, storage, mail) |
| `MASTYF_FORESIGHT_REVIEW` | `block` | What a `review` verdict does under `enforce`: `block` or `allow` |
| `MASTYF_FORESIGHT_FAIL` | `open` | If the API cannot be reached: `open` lets the call through, `closed` blocks it |
| `MASTYF_FORESIGHT_TIMEOUT_MS` | `5000` | Per-check timeout. The shared API answers in about 1–2 s end to end; when it does not answer in time, `MASTYF_FORESIGHT_FAIL` decides |
| `MASTYF_FORESIGHT_URL` | `https://api.mastyf.ai` | API endpoint (private deployments; https or localhost only) |
| `MASTYF_FORESIGHT_DISABLE` | unset | `1` turns it off even when a key is saved |

A blocked call never reaches the tool. The agent receives the reason, for example `Foresight-L block (critical): deletes data; runs shell commands. Decision dec_…`, and the block is logged with rule `foresight-l:block`. Decisions (without arguments) are also listed in `~/.mastyf-ai/foresight-decisions.jsonl`.

## Speed

The shared API runs on CPU servers: about 0.6 s per decision on the server (median of live calls, 24 Dec 2026), plus network time. That's fine in shadow mode, where nothing waits on it. Enterprise runs on dedicated GPUs at about 85 ms of model time per decision, fast enough to sit inline in front of every call.
