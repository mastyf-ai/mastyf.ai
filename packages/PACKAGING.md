# Packaging Guide

| Package | Purpose |
|---------|---------|
| `@mastyf_ai/server` (root) | **Primary** — CLI, proxy, scanners |
| `@mastyf_ai/core` | Detection engine library |
| `@mastyf_ai/cli` | Thin CLI shim |

Our free commands are on npm and pip, from the same code:

| npm | pip | Command |
|-----|-----|---------|
| `@mastyf_ai/connect` | `mastyf-connect` | `mastyf-connect` |
| `@mastyf_ai/check` | `mastyf-check` | `mastyf-check` |
| `@mastyf_ai/foresight-mcp` | `mastyf-foresight-mcp` | `foresight-mcp` |

To build the pip packages: `node packages/pip/build.mjs --published`. They go to `packages/pip/dist`.

Enterprise deployments: use Docker/Helm with `@mastyf_ai/server` image or `npm install -g @mastyf_ai/server`.
