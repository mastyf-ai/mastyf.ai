# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Copilot, Cursor and others) working in this
repository. People are welcome to read it too; the guide for human contributors is
[CONTRIBUTING.md](CONTRIBUTING.md).

Mastyf checks what AI agents do: each tool call before it runs, and each tool result before the
agent sees it. This repository holds the open parts: the rules engine, the free check program and
the client libraries.

## Where things are

| Path | What it is |
|---|---|
| `src/policy/` | The rules engine (`policy-engine.ts`) and its guards: paths, shell commands, encodings, secrets in output. |
| `src/proxy/` | The checks around a tool call and its result (`tool-call-defense-orchestrator.ts`, `response-inspection.ts`). |
| `default-policy.yaml` | The default rules. |
| `corpus/` | Attack and harmless test cases that `pnpm eval` runs against the default rules. |
| `packages/check/` | `@mastyf_ai/check`, the free check program (AGPL-3.0). It compiles code from `src/` into one file. |
| `packages/connect/` | `@mastyf_ai/connect`, which puts Foresight-L in front of the MCP servers of the agents on a machine (AGPL-3.0). |
| `packages/pip/` | Builds the pip packages of our commands from the npm ones. |
| `packages/guard/` | `@mastyf_ai/guard`, the JavaScript client for the check program (MIT). |
| `packages/python-sdk/` | `mastyf-ai` on PyPI, the Python client, with LangChain, LangGraph and OpenAI Agents adapters (MIT). |
| `packages/github-action/`, `packages/vscode-extension/` | The GitHub Action and the VS Code extension. |
| `deploy/dashboard-spa/` | The local dashboard (`pnpm dashboard:proxy`). |
| `apps/cloud/` | The mastyf.ai website. |

Leave these alone unless the task is about them:
- `paper/`, `promo/`, `reports/`, `output/`, the PDFs and blueprint files: research and marketing material.
- `packages/langchain-middleware/` and `packages/openai-agents-middleware/`: deprecated on npm in favour of `@mastyf_ai/guard`. Fix them only if asked; don't add features.

## Set up

Node.js 20 or newer, and pnpm through Corepack:

```bash
corepack enable
pnpm install
```

On Windows, some package scripts use POSIX shell commands. Run them with Git Bash as npm's script
shell, or they fail (for example on `mkdir -p`):

```bash
export npm_config_script_shell="C:/Program Files/Git/bin/bash.exe"
```

## Commands go on npm and pip

Every command we publish is available from both npm and pip, with the same options and version. When you add
one, add it to the list in `packages/pip/build.mjs` with a short README and a test. Only free commands are published.

## Check your work

Run these yourself before you say a change is done. Don't count on CI to run them for you.

| When | Command |
|---|---|
| Always | `pnpm lint` (a TypeScript type-check, `tsc --noEmit`) |
| You touched `src/policy/`, `src/proxy/`, `default-policy.yaml` or a detector | `pnpm eval`: every attack in `corpus/` must be blocked and every harmless call allowed |
| You touched the check program, or `src/` code it compiles | `pnpm --filter @mastyf_ai/check test` |
| You touched `packages/connect/`, `packages/foresight-mcp/` or `packages/pip/` | `pnpm --filter @mastyf_ai/connect test`, then `node packages/pip/build.mjs && python -m pytest packages/pip/test` |
| You touched the JavaScript client | `pnpm --filter @mastyf_ai/guard test` |
| You touched the Python client | `pnpm --filter @mastyf_ai/check build`, then in `packages/python-sdk/`: `uv run --isolated --with pytest --with pytest-asyncio --with ".[langchain,langgraph,middleware,openai-agents]" pytest tests -q` |
| Larger changes | `pnpm test` (slow) |

`pnpm test` on `main` already has some failing tests and some that fail only under load. Before you
blame or fix a failure, run the same test on `main` without your change. If it fails there too, say
so in the pull request and leave it alone; don't fold unrelated fixes into your change.

A change that lets one corpus attack through, or blocks one harmless call, needs a stated reason in
the pull request.

## Rules for this repository

- **`dist/` is committed and lags behind `src/`.** Don't rebuild it or commit build output as part of
  an unrelated change: a rebuild changes thousands of files. If your fix must reach `dist/`, say so in
  the pull request.
- **The free check program swaps some modules for stubs** (`packages/check/aliases.mjs`, `packages/check/stubs/`).
  Code under `src/` that the check program compiles must keep working with those stubs. Its tests
  (`bundle.test.ts`, `free-boundary-env.test.ts`) catch most mistakes.
- **No working bypasses in public.** A prompt, payload, path or sequence of calls that gets past the
  current release is a vulnerability. Don't put it in a public issue, pull request, commit message or
  test until it's fixed; report it as [SECURITY.md](SECURITY.md) says. Attack classes that are already
  public are fine.
- **Test data is fake.** Use documentation examples for secrets (`AKIAIOSFODNN7EXAMPLE`, `ghp_` plus
  made-up characters), `example.com` / `example` domains for attackers, and never a real key, token or
  personal detail.
- **New corpus cases** go in `corpus/attacks/<class>/` or `corpus/benign/`, one JSON file each, in the
  format [corpus/README.md](corpus/README.md) describes.
- **Lockfile:** change `pnpm-lock.yaml` only through pnpm.
- **Licences:** `packages/check` and the root are AGPL-3.0; `packages/guard` and `packages/python-sdk`
  are MIT. Don't copy code between them in a way that changes its licence.

## Pull requests

- One topic per pull request.
- Fill in the template: what changed, and under "How I checked it" the commands you ran and what they
  printed, including any failures that were already on `main`.
- Write plainly. Say what the change does, not how important it is.
