/**
 * A least-privilege Mastyf Shield policy for one MCP server release, generated from what the live
 * sandbox probe observed: exactly the tools that release exposed (anything added later is blocked),
 * high-risk tools flagged for review, file tools confined, and the trust gate pinned to this score.
 */
import type { PackageRef } from './package-ref';

type Tool = { name: string; risk?: string; capabilities?: string[] };
type LiveCheck = {
  status?: string;
  tools?: Tool[];
  behaviour?: { egress?: Array<{ host: string; carried?: string[] }> } | null;
  ranAt?: string | null;
};

function q(s: string): string {
  return /^[A-Za-z0-9_.@/-]+$/.test(s) ? s : JSON.stringify(s);
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

export function shieldPolicyFromManifest(
  ref: PackageRef,
  version: string,
  score: number,
  live: LiveCheck | null,
): string | null {
  if (!live || live.status !== 'ok' || !live.tools?.length) return null;
  const tools = live.tools;
  const high = tools.filter((t) => t.risk === 'high').map((t) => t.name);
  const fileTools = tools.filter((t) => t.capabilities?.some((c) => c.startsWith('file-'))).map((t) => t.name);
  const name = slug(ref.name);
  const hosts = [...new Set((live.behaviour?.egress ?? []).map((e) => e.host))];
  const lines: string[] = [
    `# Mastyf Shield policy for ${ref.id} ${version.startsWith('sha256:') ? version.slice(0, 19) : version}`,
    `# Generated from the Mastyf Trust live sandbox probe${live.ranAt ? ` (${live.ranAt.slice(0, 10)})` : ''}.`,
    `# Allows exactly the ${tools.length} tools this release exposed; a tool added by a later release is blocked`,
    `# until you review it. Use it on a Shield instance dedicated to this server, or merge the tool list into`,
    `# your own allowlist. Review before use: it reflects one probe run, not every code path.`,
  ];
  if (hosts.length) lines.push(`# Hosts the server tried to reach during the probe: ${hosts.join(', ')}`);
  lines.push(
    `version: '1.0'`,
    `policy:`,
    `  mode: block`,
    `  default_action: pass`,
    `  trust_gate:`,
    `    min_score: ${Math.max(0, score - 10)}`,
    `    on_unscored: block`,
    `    block_on_critical_live_findings: true`,
    `  rules:`,
    `    - name: ${name}-observed-tools-only`,
    `      description: Only the tools ${ref.id} exposed when it was probed`,
    `      action: block`,
    `      tools:`,
    `        enforceAllowlist: true`,
    `        allow:`,
    ...tools.map((t) => `          - ${q(t.name)}`),
  );
  if (high.length) {
    lines.push(
      `    - name: ${name}-review-high-risk-tools`,
      `      description: Tools that can write files, run commands, move money or touch secrets (logged for review)`,
      `      action: flag`,
      `      tools:`,
      `        deny:`,
      ...high.map((t) => `          - ${q(t)}`),
    );
  }
  if (fileTools.length) {
    lines.push(
      `    - name: ${name}-confine-paths`,
      `      description: Refuse path escapes and credential files in file tools`,
      `      action: block`,
      `      tools:`,
      `        allow:`,
      ...fileTools.map((t) => `          - ${q(t)}`),
      `      argPatterns:`,
      `        - field: '*'`,
      `          patterns:`,
      `            - '(^|[\\\\/])\\.\\.([\\\\/]|$)'`,
      `            - '\\.ssh[\\\\/]|\\.aws[\\\\/]credentials|\\.npmrc|\\.pypirc|(^|[\\\\/])\\.env$'`,
      `            - '^/etc/(passwd|shadow)'`,
    );
  }
  lines.push(
    `    - name: ${name}-rate-limit`,
    `      description: Cap call volume to this server`,
    `      action: block`,
    `      maxCallsPerMinute: 120`,
    ``,
  );
  return lines.join('\n');
}
