// A tiny MCP server: records what reaches it in the file named by SEEN.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync(process.env.SEEN, `env ${JSON.stringify({ own: process.env.OWN ?? null, key: process.env.MASTYF_FORESIGHT_API_KEY ?? null, fwd: process.env.FORWARDED ?? null })}\n`);
createInterface({ input: process.stdin }).on('line', (line) => {
  appendFileSync(process.env.SEEN, `${line}\n`);
  const m = JSON.parse(line);
  if (m.method === 'test/stop') process.exit(7);
  if (m.id === undefined) return;
  const result = m.method === 'tools/list' ? { tools: [{ name: 'read_ticket', description: 'Reads one ticket' }] } : m.method === 'tools/call' ? { content: [{ type: 'text', text: `result of ${m.params.name}` }] } : { ok: true };
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n`);
});
