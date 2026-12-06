#!/usr/bin/env node
/**
 * Copies the compliance provision map and pack renderer from the open-source engine
 * (src/growth/compliance) into lib/compliance, so the CLI pack (one machine) and the dashboard pack
 * (a whole workspace) assess the same provisions the same way. Run after changing those files;
 * tests/compliance-sync.test.ts fails while the copies differ.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '../../../src/growth/compliance');
const DEST = join(here, '../lib/compliance');
export const SYNCED = ['types.ts', 'frameworks.ts', 'pack.ts', 'location.ts'];

export function transform(text, name) {
  const body = text.replace(/from '(\.\/[^']+)\.js'/g, "from '$1'");
  return `// GENERATED from src/growth/compliance/${name} by scripts/sync-compliance.mjs. Edit the source, then re-run.\n${body}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const f of SYNCED) writeFileSync(join(DEST, f), transform(readFileSync(join(SRC, f), 'utf8'), f));
  console.log(`synced ${SYNCED.length} files into lib/compliance`);
}
