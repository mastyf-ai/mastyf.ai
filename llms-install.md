# mastyf.ai — free checks for an agent's MCP tool calls

Mastyf checks every tool call before it reaches an MCP server, and every result before the model
reads it: reading secret files, sending data out, shell injection, hidden instructions in tool
results. It runs on this machine; nothing is sent to Mastyf.

## Install

Nothing to install globally. It needs Node.js 20 or newer; `npx` fetches the free package
`@mastyf_ai/check` on first use.

```bash
# Check that it works: this call is blocked (exit code 2)
npx -y @mastyf_ai/check test read_file '{"path":"/etc/passwd"}'
```

## MCP config

Mastyf is not an MCP server of its own. It goes in front of each MCP server you want protected:
put `npx -y @mastyf_ai/check proxy --` before the server's command. For example, in Cline's MCP
settings (`cline_mcp_settings.json`):

Before:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/project"]
    }
  }
}
```

After:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": [
        "-y", "@mastyf_ai/check", "proxy", "--",
        "npx", "-y", "@modelcontextprotocol/server-filesystem", "/path/to/project"
      ]
    }
  }
}
```

Keep the server's `env` block as it is; the proxy passes it on. Restart the MCP servers after the
change. A blocked call never reaches the server; the client gets an error saying
"Blocked by Mastyf AI (...)" and which check stopped it.

## Options

```bash
npx -y @mastyf_ai/check proxy [--policy <file>] [--mode block|observe] -- <command> [args...]
```

- `--mode observe`: log what would be blocked without blocking.
- `--policy <file>`: your own rules. Start from a copy of `check-default-policy.yaml` in the
  package, because your file replaces the default rules.

## Verification

```bash
npx -y @mastyf_ai/check --version
# mastyf-check 0.1.1: Mastyf's free checks for AI agents' tool calls, on this machine.
```

## Not this package

`@mastyf_ai/server` (the old gateway) is deprecated: versions up to 4.1.13 are affected by
GHSA-vr58-8mmm-pg6c. Use `@mastyf_ai/check` as above, or `@mastyf_ai/guard` in your own agent's code.
