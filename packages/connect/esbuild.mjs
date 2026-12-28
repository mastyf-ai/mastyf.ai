// Builds dist/mastyf-connect.cjs: one file that runs with Node alone, so it can be copied out of the npx cache.
// Only the shared files listed here may be bundled from the repository's src/. Anything else fails the build: this
// package is free, and must not carry the server's paid or agentic code.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'));
// The pip package holds the same program; only the command people type differs, and that it keeps its own Node.
const pip = process.argv.includes('--pip');
const outfile = resolve(here, pip ? 'dist/pip/mastyf-connect.cjs' : 'dist/mastyf-connect.cjs');
const SHARED = ['src/connect/agent-config.ts', 'src/connect/agents.ts', 'src/growth/shield-link.ts', 'src/utils/config-encoding.ts'];

const out = await build({
  entryPoints: [resolve(here, 'src/bin.ts')],
  outfile,
  absWorkingDir: resolve(here, '../..'),
  bundle: true,
  metafile: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { __VERSION__: JSON.stringify(version), __COMMAND__: JSON.stringify(pip ? 'mastyf-connect' : 'npx @mastyf_ai/connect'), __KEEP_NODE__: String(pip) },
  banner: { js: '#!/usr/bin/env node' },
  legalComments: 'inline',
  logLevel: 'warning',
});
const extra = Object.keys(out.metafile.inputs).filter((f) => f.startsWith('src/') && !SHARED.includes(f));
if (extra.length) throw new Error(`not allowed in the free package: ${extra.join(', ')}`);
console.log(`built ${outfile}`);
