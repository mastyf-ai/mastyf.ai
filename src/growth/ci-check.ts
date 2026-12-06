/**
 * `mastyf-ai ci-check`: the pull request check. Finds the MCP configs committed in a repo, compares
 * them with the base branch, looks every server up in Mastyf Certified and writes one markdown
 * comment (the Action posts it on the PR and updates it on each push).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { serversInConfig, type InstalledServer } from './inventory.js';
import { concerns, CONCERN_TEXT, gradeBelow, resultKey, type CertifiedResult } from './certified-check.js';
import { CAPABILITY_ORDER, CAPABILITY_TEXT, capabilitiesOfServerKind, type Capability } from './damage-map.js';

/** Where projects commit MCP server configs. */
export const REPO_CONFIG_FILES = [
  '.mcp.json',
  'mcp.json',
  '.cursor/mcp.json',
  '.vscode/mcp.json',
  '.windsurf/mcp.json',
  '.claude/mcp.json',
  '.gemini/settings.json',
  'claude_desktop_config.json',
];

export const COMMENT_MARKER = '<!-- mastyf-pr-check -->';

function parse(text: string | null, file: string): InstalledServer[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    return serversInConfig(raw, { agentId: 'repo', agentName: file, configPath: file });
  } catch {
    return [];
  }
}

function gitShow(root: string, ref: string, file: string): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4 << 20 }).toString('utf8');
  } catch {
    return null;
  }
}

export type Change = 'added' | 'changed' | 'unchanged' | 'removed';

export interface RepoServer {
  file: string;
  name: string;
  change: Change;
  server: InstalledServer;
  reach: Capability[];
}

export function repoServers(opts: { root: string; base?: string | null; files?: string[]; readFile?: (f: string) => string | null; readBase?: (f: string) => string | null }): RepoServer[] {
  const files = opts.files?.length ? opts.files : REPO_CONFIG_FILES;
  const readFile = opts.readFile ?? ((f: string) => {
    try {
      return fs.readFileSync(path.join(opts.root, f), 'utf8');
    } catch {
      return null;
    }
  });
  const readBase = opts.readBase ?? ((f: string) => (opts.base ? gitShow(opts.root, opts.base, f) : null));
  const out: RepoServer[] = [];
  for (const file of files) {
    const now = parse(readFile(file), file);
    const before = opts.base || opts.readBase ? parse(readBase(file), file) : null;
    const was = new Map((before ?? []).map((s) => [s.name, s]));
    for (const s of now) {
      const prev = was.get(s.name);
      const change: Change = !before ? 'unchanged' : !prev ? 'added' : JSON.stringify(prev.original) !== JSON.stringify(s.original) ? 'changed' : 'unchanged';
      out.push({ file, name: s.name, change, server: s, reach: capabilitiesOfServerKind(s.name, s.pkg?.id ?? null) });
      was.delete(s.name);
    }
    for (const s of was.values()) out.push({ file, name: s.name, change: 'removed', server: s, reach: [] });
  }
  return out;
}

export interface CiOutcome {
  markdown: string;
  failures: string[];
}

const ICON: Record<Change, string> = { added: '🆕', changed: '✏️', unchanged: '', removed: '🗑️' };

export function renderCiComment(
  servers: RepoServer[],
  certified: Map<string, CertifiedResult> | null,
  opts: { site: string; failUnder?: string | null; failOnCritical?: boolean; certifiedError?: string | null },
): CiOutcome {
  const site = opts.site.replace(/\/+$/, '');
  const live = servers.filter((s) => s.change !== 'removed');
  const touched = live.filter((s) => s.change === 'added' || s.change === 'changed');
  const failures: string[] = [];

  const rows = live.map((s) => {
    const c = s.server.pkg ? certified?.get(resultKey(s.server.pkg)) : undefined;
    const worries = concerns(c);
    const graded = c?.status === 'scored';
    if (s.change !== 'unchanged' || !touched.length) {
      if (opts.failOnCritical && (worries.includes('critical-cve') || worries.includes('critical-live'))) {
        failures.push(`${s.name}: ${worries.filter((w) => w.startsWith('critical')).map((w) => CONCERN_TEXT[w]).join(', ')}`);
      }
      if (opts.failUnder && graded && gradeBelow(c!.grade, opts.failUnder)) failures.push(`${s.name}: grade ${c!.grade} is below ${opts.failUnder}`);
    }
    const pkg = s.server.pkg
      ? `[\`${s.server.pkg.id}${s.server.pkg.version ? '@' + s.server.pkg.version : ''}\`](${site}/certified/${encodeURIComponent(s.server.pkg.id)})`
      : s.server.transport === 'http' ? 'remote' : 'local';
    const grade = graded ? `**${c!.grade}** (${c!.score})` : s.server.pkg ? 'being scored' : '—';
    const reach = CAPABILITY_ORDER.filter((cap) => s.reach.includes(cap) && cap !== 'write_data').map((cap) => CAPABILITY_TEXT[cap]).join(', ') || '—';
    return `| ${ICON[s.change]} \`${s.name}\` | ${pkg} | ${grade} | ${worries.map((w) => CONCERN_TEXT[w]).join('; ') || '—'} | ${reach} |`;
  });

  const removed = servers.filter((s) => s.change === 'removed');
  const lines: string[] = [COMMENT_MARKER, '### Mastyf MCP check', ''];
  if (live.length === 0 && removed.length === 0) {
    lines.push('No MCP server configs found in this repository.');
  } else {
    const newReach = touched.flatMap((s) => s.reach.filter((c) => c !== 'write_data'));
    lines.push(
      touched.length
        ? `This change adds or edits **${touched.length}** MCP server${touched.length === 1 ? '' : 's'}${
            newReach.length ? `, giving agents the ability to ${[...new Set(newReach)].map((c) => CAPABILITY_TEXT[c]).slice(0, 3).join(', ')}` : ''
          }.`
        : `${live.length} MCP server${live.length === 1 ? '' : 's'} configured; none changed in this pull request.`,
      '',
      '| Server | Package | Certified | Look at | Agents can |',
      '|---|---|---|---|---|',
      ...rows,
    );
    if (removed.length) lines.push('', `Removed: ${removed.map((s) => `\`${s.name}\``).join(', ')}`);
    if (opts.certifiedError) lines.push('', `_Mastyf Certified could not be reached (${opts.certifiedError}); scores are missing._`);
    lines.push(
      '',
      failures.length ? `**Failing:** ${failures.join('; ')}` : '',
      '<sub>Scores from [Mastyf Certified](' + site + '/certified), read from its public database; new servers are scored overnight. ' +
        'Enforce limits on what these servers can do at run time with [Mastyf Shield](' + site + '/shield).</sub>',
    );
  }
  return { markdown: lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n') + '\n', failures };
}
