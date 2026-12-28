# What's in this repository

This repository has grown over time, and not everything in it is in use. This page says which parts
are current, which are old, and which are research or marketing material, so you know where a change
will matter. Checked on 2026-12-24 against npm, PyPI and the code.

## Current

These are released and kept up to date. Changes here reach users.

| Path | What it is | Released as |
|---|---|---|
| `src/`, `default-policy.yaml` | The rules engine and the checks around each tool call and result. The check program below compiles its free parts. | (part of the packages below) |
| `corpus/` | Attack and harmless test cases; `pnpm eval` runs them against the default rules. | |
| `packages/check/` | The free check program: a local service, an MCP proxy and the Copilot hooks. | [`@mastyf_ai/check`](https://www.npmjs.com/package/@mastyf_ai/check) on npm, single-file builds on [GitHub Releases](https://github.com/mastyf-ai/mastyf.ai/releases) |
| `packages/guard/` | JavaScript client for the check program, with LangChain.js, OpenAI Agents and Mastra adapters. | [`@mastyf_ai/guard`](https://www.npmjs.com/package/@mastyf_ai/guard) |
| `packages/python-sdk/` | Python client, with LangChain, LangGraph and OpenAI Agents adapters. | [`mastyf-ai`](https://pypi.org/project/mastyf-ai/) on PyPI |
| `packages/foresight-js/`, `packages/foresight-python/`, `packages/foresight-mcp/`, `packages/foresight-postman/` | Clients for the Foresight-L API. | [`@mastyf_ai/foresight`](https://www.npmjs.com/package/@mastyf_ai/foresight), [`mastyf-foresight`](https://pypi.org/project/mastyf-foresight/), [`@mastyf_ai/foresight-mcp`](https://www.npmjs.com/package/@mastyf_ai/foresight-mcp), a Postman collection |
| `packages/vscode-extension/` | The VS Code extension. | Publisher `MastyfLabs` on the VS Code Marketplace and Open VSX |
| `deploy/dashboard-spa/` and the root package | The local dashboard and proxy you run from a clone ([README Quick start](../README.md#quick-start)). | Run from the repository, not from npm |
| `apps/cloud/` | The mastyf.ai website. | mastyf.ai |

## Built, not released yet

| Path | What it is |
|---|---|
| `packages/github-action/` | The "protect your agent" GitHub Action. Its public repository isn't set up yet. |
| `packages/harness/`, `packages/preflight/` | Not published. |

## Old releases

The code stays because other parts of the repository use it, but the npm releases are old and
aren't kept up to date. Don't add features here; fixes for code the current parts use are fine.

| Package | Last npm release |
|---|---|
| Root package `@mastyf_ai/server` | 4.1.13; every published release (4.1.7 to 4.1.13) is deprecated on npm because of security advisory [GHSA-vr58-8mmm-pg6c](https://github.com/mastyf-ai/mastyf.ai/security/advisories/GHSA-vr58-8mmm-pg6c). Run it from the repository instead. |
| `packages/cli/` (`@mastyf_ai/cli`) | 4.1.7, July 2026 |
| `packages/core/` (`@mastyf_ai/core`) | 4.1.7, July 2026 |
| `packages/server/` (`@mastyf_ai/mcp-server`) | 4.1.8, July 2026 |
| `packages/plugin-sdk/` (`@mastyf_ai/plugin-sdk`) | 4.1.7, July 2026 |
| `packages/mtx/` (`@mastyf_ai/mtx`) | 4.1.7, July 2026 |
| `packages/tool-registry/` (`@mastyf_ai/tool-registry`) | 0.1.2, September 2026 |

## Deprecated

| Package | Use instead |
|---|---|
| `packages/langchain-middleware/` (`@mastyf_ai/langchain-middleware`) | `@mastyf_ai/guard/langchain` |
| `packages/openai-agents-middleware/` (`@mastyf_ai/openai-agents-middleware`) | `@mastyf_ai/guard/openai-agents` |

## Experimental

| Path | What it is |
|---|---|
| `apps/proxy-core/` | A Go data plane. Not production-hardened (see its README). |

## Research, tools and marketing material

These don't ship to users. Change them only if your task is about them.

| Path | What it is |
|---|---|
| `paper/` | The research paper and its scripts. |
| `benchmarks/`, `eval/`, `adversarial-harness/`, `scenarios/`, `security-swarm/` | Measurement, testing and red-team tools. |
| `reports/`, `output/` | Generated reports and results. |
| `promo/`, `assets/`, `mastyf-threat-lab-blueprint.pdf` | Marketing and design material. |

## Not open for contributions

| Path | Why |
|---|---|
| `apps/mastyf-shield-desktop/` | The launcher for Shield, the paid desktop app. Contributions stay in the open-source project and don't go into paid products, so pull requests here aren't accepted. |

## `dist/`

`dist/` holds a committed build of the root package, which the README's Quick start runs
(`node dist/cli.js`). It isn't rebuilt on every change, so it lags behind `src/`. Don't rebuild or
commit it as part of an unrelated change.
