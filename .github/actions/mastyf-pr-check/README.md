# Mastyf MCP pull request check

Comments on every pull request that touches an MCP config (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, …) with:

- each server's [Mastyf Certified](https://www.mastyf.ai/certified) grade, known vulnerabilities and newest release;
- what the added or changed servers let an agent do (delete data, move money, send data out, run code, …);
- servers removed by the change.

One comment per pull request, updated on each push. Scores come from Certified's public database; servers it has not seen before are queued and scored overnight. No key or account needed.

```yaml
# .github/workflows/mastyf-mcp.yml
name: Mastyf MCP check
on:
  pull_request:
    paths: ['**/mcp.json', '**/.mcp.json', '**/mcp_config.json', '**/claude_desktop_config.json', '.gemini/settings.json']
permissions:
  contents: read
  pull-requests: write
jobs:
  mcp:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mastyf-ai/mastyf.ai/.github/actions/mastyf-pr-check@main
        with:
          fail_on_critical: 'true'   # fail on a critical CVE or live-sandbox finding
          fail_under: ''             # e.g. 'C' to fail on D and F grades
```

Run the same check locally: `npx @mastyf_ai/server ci-check --base origin/main`.
