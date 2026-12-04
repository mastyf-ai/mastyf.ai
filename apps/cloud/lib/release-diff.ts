/**
 * What changed between two scored releases of the same MCP server, computed from the stored checks.
 *
 * Besides score and dependency changes, this compares the tool definitions the live probe recorded:
 * a release that silently changes what an existing tool says to the model (or adds a tool that can
 * write files or run commands) is exactly the "rug pull" that pinning a version is meant to stop.
 */

type Check = Record<string, unknown> & { id?: string };

export type ReleaseDiff = {
  fromVersion: string;
  toVersion: string;
  scoreDelta: number | null;
  dependencies: { added: string[]; removed: string[]; changed: string[] };
  tools: {
    compared: boolean;
    added: Array<{ name: string; risk: string }>;
    removed: string[];
    /** Same tool name, different description or input schema. */
    redefined: string[];
    riskRaised: Array<{ name: string; from: string; to: string }>;
  };
  findings: { introduced: string[]; resolved: string[] };
  provenance: { before: boolean | null; after: boolean | null };
  /** Worse for users: score drop, new serious finding, lost provenance, riskier or redefined tools. */
  worsened: boolean;
  reasons: string[];
};

function find(checks: unknown, id: string): Check | undefined {
  return Array.isArray(checks) ? (checks as Check[]).find((c) => c?.id === id) : undefined;
}

function depName(spec: string): string {
  const at = spec.lastIndexOf('@');
  return at > 0 ? spec.slice(0, at) : spec.split(/[<>=!~ ;[]/)[0]!;
}

type Tool = { name: string; risk?: string; descriptionHash?: string };

function serious(checks: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const probe = find(checks, 'behavioral-probe');
  for (const f of (probe?.findings as Array<Record<string, unknown>> | undefined) ?? []) {
    const triage = (f.triage as { status?: string } | null)?.status ?? 'confirmed-pattern';
    if (triage !== 'confirmed-pattern') continue;
    if (f.severity !== 'critical' && f.severity !== 'high') continue;
    // Line numbers move between releases; identify a finding by rule and file.
    out.set(`code:${f.id}:${f.file}`, `${f.title} (${f.file})`);
  }
  const live = find(checks, 'live-probe');
  for (const f of ((live?.behaviour as { findings?: Array<Record<string, unknown>> } | null)?.findings) ?? []) {
    if (f.severity !== 'critical' && f.severity !== 'high') continue;
    out.set(`live:${f.id}:${f.title}`, String(f.title));
  }
  const cves = find(checks, 'cve-findings');
  for (const f of (cves?.findings as Array<Record<string, unknown>> | undefined) ?? []) {
    if (f.severity === 'CRITICAL' || f.severity === 'HIGH') out.set(`cve:${f.id}`, `${f.id} (${f.severity})`);
  }
  return out;
}

const RISK_ORDER: Record<string, number> = { low: 0, medium: 1, high: 2 };

export function diffReleases(
  prev: { version: string; score: number | null; checks: unknown },
  next: { version: string; score: number | null; checks: unknown },
): ReleaseDiff {
  const reasons: string[] = [];
  const scoreDelta = prev.score !== null && next.score !== null ? next.score - prev.score : null;
  if (scoreDelta !== null && scoreDelta <= -5) reasons.push(`Score fell by ${-scoreDelta} points.`);

  // Dependencies
  const pd = new Map(((find(prev.checks, 'dependencies')?.list as string[] | undefined) ?? []).map((s) => [depName(s), s]));
  const nd = new Map(((find(next.checks, 'dependencies')?.list as string[] | undefined) ?? []).map((s) => [depName(s), s]));
  const added = [...nd.keys()].filter((k) => !pd.has(k)).map((k) => nd.get(k)!);
  const removed = [...pd.keys()].filter((k) => !nd.has(k)).map((k) => pd.get(k)!);
  const changed = [...nd.keys()].filter((k) => pd.has(k) && pd.get(k) !== nd.get(k)).map((k) => `${pd.get(k)} → ${nd.get(k)}`);

  // Tools (only when both releases were live-probed)
  const pt = (find(prev.checks, 'live-probe')?.tools as Tool[] | undefined) ?? null;
  const nt = (find(next.checks, 'live-probe')?.tools as Tool[] | undefined) ?? null;
  const tools: ReleaseDiff['tools'] = { compared: Boolean(pt && nt), added: [], removed: [], redefined: [], riskRaised: [] };
  if (pt && nt) {
    const pm = new Map(pt.map((t) => [t.name, t]));
    const nm = new Map(nt.map((t) => [t.name, t]));
    for (const [name, t] of nm) {
      const before = pm.get(name);
      if (!before) tools.added.push({ name, risk: t.risk ?? 'low' });
      else {
        if (before.descriptionHash && t.descriptionHash && before.descriptionHash !== t.descriptionHash) tools.redefined.push(name);
        if ((RISK_ORDER[t.risk ?? 'low'] ?? 0) > (RISK_ORDER[before.risk ?? 'low'] ?? 0)) {
          tools.riskRaised.push({ name, from: before.risk ?? 'low', to: t.risk ?? 'low' });
        }
      }
    }
    tools.removed = [...pm.keys()].filter((n) => !nm.has(n));
    const riskyNew = tools.added.filter((t) => t.risk === 'high');
    if (riskyNew.length) reasons.push(`New high-risk tool(s): ${riskyNew.map((t) => t.name).join(', ')}.`);
    if (tools.redefined.length) reasons.push(`Existing tool definitions changed: ${tools.redefined.join(', ')}.`);
    if (tools.riskRaised.length) reasons.push(`Tools gained riskier capabilities: ${tools.riskRaised.map((t) => t.name).join(', ')}.`);
  }

  // Serious findings
  const ps = serious(prev.checks);
  const ns = serious(next.checks);
  const introduced = [...ns.keys()].filter((k) => !ps.has(k)).map((k) => ns.get(k)!);
  const resolved = [...ps.keys()].filter((k) => !ns.has(k)).map((k) => ps.get(k)!);
  if (introduced.length) reasons.push(`New serious finding(s): ${introduced.slice(0, 3).join('; ')}.`);

  // Provenance
  const pp = find(prev.checks, 'provenance');
  const np = find(next.checks, 'provenance');
  const provenance = { before: pp ? Boolean(pp.verified) : null, after: np ? Boolean(np.verified) : null };
  if (provenance.before === true && provenance.after === false) reasons.push('The release lost its build provenance attestation.');

  // A new install-time script is a classic supply-chain move.
  const hook = (checks: unknown) =>
    ((find(checks, 'behavioral-probe')?.findings as Array<Record<string, unknown>> | undefined) ?? []).some(
      (f) => f.category === 'install-script',
    );
  if (!hook(prev.checks) && hook(next.checks)) reasons.push('An install-time script was added.');

  return {
    fromVersion: prev.version,
    toVersion: next.version,
    scoreDelta,
    dependencies: { added, removed, changed },
    tools,
    findings: { introduced, resolved },
    provenance,
    worsened: reasons.length > 0,
    reasons,
  };
}
