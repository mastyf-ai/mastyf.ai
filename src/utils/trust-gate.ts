/**
 * Trust gate — blocks tool calls to MCP servers whose public Mastyf Trust score is below the
 * policy minimum, or whose live sandbox probe found critical behaviour (credential exfiltration,
 * command injection, credential harvesting).
 *
 * Enabled by `policy.trust_gate` in the policy file. When a server is started, its package is
 * read from the launch command (npx / uvx / pipx / docker run / node .../node_modules/<pkg>) and
 * its score is fetched once and cached; tool calls then check the cached verdict synchronously.
 */

export interface TrustGateConfig {
  /** Minimum Mastyf Trust score (0-100). */
  min_score?: number;
  /** What to do when the package is not scored yet or the score service cannot be reached. */
  on_unscored?: 'block' | 'allow';
  /** Block servers whose live sandbox probe found critical behaviour. Default true. */
  block_on_critical_live_findings?: boolean;
  /** Block when the pinned version differs from the release that was scored. Default false. */
  require_scored_version?: boolean;
}

export interface PackageTarget {
  /** Mastyf Trust package id: npm name, pypi:<name> or docker:<ns>/<repo>. */
  id: string;
  /** Pinned version or image digest, when the launch command pins one. */
  version: string | null;
}

export interface TrustVerdict {
  status: 'scored' | 'unscored' | 'unavailable';
  packageId: string;
  score?: number;
  grade?: string;
  scoredVersion?: string;
  latestVersion?: string | null;
  criticalLiveFindings?: string[];
  checkedAt: number;
}

const DEFAULT_API = 'https://www.mastyf.ai';
const TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 8000;

const targets = new Map<string, PackageTarget>();
const verdicts = new Map<string, TrustVerdict>();
const inflight = new Map<string, Promise<TrustVerdict>>();

function splitVersion(spec: string, sep: '@' | '=='): { name: string; version: string | null } {
  if (sep === '==') {
    const [name, version] = spec.split('==');
    return { name: name!, version: version || null };
  }
  const at = spec.lastIndexOf('@');
  if (at > 0) return { name: spec.slice(0, at), version: spec.slice(at + 1) || null };
  return { name: spec, version: null };
}

/** Read the package an MCP server is launched from. Returns null for commands it cannot attribute. */
export function packageFromCommand(command: string, args: string[]): PackageTarget | null {
  const bin = command.split(/[\\/]/).pop()!.replace(/\.(cmd|exe)$/i, '');
  const rest = args.filter((a) => a !== '--');
  const positional = (list: string[], flagsWithValue: Set<string>) => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (a.startsWith('-')) {
        if (flagsWithValue.has(a)) i++;
        continue;
      }
      return { value: a, index: i };
    }
    return null;
  };

  if (bin === 'npx' || bin === 'bunx' || ((bin === 'pnpm' || bin === 'yarn') && rest[0] === 'dlx')) {
    const list = bin === 'pnpm' || bin === 'yarn' ? rest.slice(1) : rest;
    const pIdx = list.findIndex((a) => a === '-p' || a === '--package');
    const spec = pIdx >= 0 ? list[pIdx + 1] : positional(list, new Set(['-c', '--call']))?.value;
    if (!spec) return null;
    const { name, version } = splitVersion(spec, '@');
    return { id: name, version: version && version !== 'latest' ? version : null };
  }
  if (bin === 'uvx' || (bin === 'uv' && rest[0] === 'tool' && rest[1] === 'run') || (bin === 'pipx' && rest[0] === 'run')) {
    const list = bin === 'uvx' ? rest : bin === 'uv' ? rest.slice(2) : rest.slice(1);
    const fromIdx = list.indexOf('--from');
    const spec = fromIdx >= 0 ? list[fromIdx + 1] : positional(list, new Set(['--python', '--with', '--index-url']))?.value;
    if (!spec) return null;
    const { name, version } = splitVersion(spec.split('[')[0]!, '==');
    return { id: `pypi:${name.toLowerCase().replace(/[-_.]+/g, '-')}`, version };
  }
  if (bin === 'docker' || bin === 'podman') {
    if (rest[0] !== 'run') return null;
    const valueFlags = new Set(['-e', '--env', '-v', '--volume', '--name', '--network', '-p', '--publish', '-w', '--workdir', '--env-file', '-u', '--user', '--memory', '--cpus', '--entrypoint', '--mount', '--label', '-l', '--platform', '--pull']);
    const image = positional(rest.slice(1), valueFlags)?.value;
    if (!image) return null;
    const [ref, digest] = image.split('@');
    let repo = ref!.replace(/^(?:docker\.io|index\.docker\.io|registry-1\.docker\.io)\//, '');
    if (/^[^/]+\.[^/]+\//.test(repo)) return null; // other registries are not scored
    repo = repo.replace(/:[^/]+$/, '');
    if (!repo.includes('/')) repo = `library/${repo}`;
    return { id: `docker:${repo.toLowerCase()}`, version: digest ?? null };
  }
  if (bin === 'node' || bin === 'bun') {
    const script = rest.find((a) => !a.startsWith('-'));
    const m = script ? /node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(script) : null;
    return m ? { id: m[1]!.replace(/\\/g, '/'), version: null } : null;
  }
  return null;
}

/** Record which package a server runs; call when the server is spawned. */
export function registerServerPackage(serverName: string, command: string, args: string[]): PackageTarget | null {
  const target = packageFromCommand(command, args);
  if (target) targets.set(serverName, target);
  else targets.delete(serverName);
  return target;
}

export function getServerPackage(serverName: string): PackageTarget | null {
  return targets.get(serverName) ?? null;
}

async function fetchVerdict(target: PackageTarget): Promise<TrustVerdict> {
  const base = (process.env.MASTYF_TRUST_API_URL || DEFAULT_API).replace(/\/$/, '');
  const url = `${base}/api/v1/certified/check?package=${encodeURIComponent(target.id)}${target.version ? `&version=${encodeURIComponent(target.version)}` : ''}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (res.status === 404) return { status: 'unscored', packageId: target.id, checkedAt: Date.now() };
    if (!res.ok) return { status: 'unavailable', packageId: target.id, checkedAt: Date.now() };
    const body = (await res.json()) as {
      score?: number; grade?: string; scoredVersion?: string; latestVersion?: string | null; criticalLiveFindings?: string[];
    };
    if (typeof body.score !== 'number') return { status: 'unscored', packageId: target.id, checkedAt: Date.now() };
    return {
      status: 'scored',
      packageId: target.id,
      score: body.score,
      grade: body.grade,
      scoredVersion: body.scoredVersion,
      latestVersion: body.latestVersion ?? null,
      criticalLiveFindings: Array.isArray(body.criticalLiveFindings) ? body.criticalLiveFindings : [],
      checkedAt: Date.now(),
    };
  } catch {
    return { status: 'unavailable', packageId: target.id, checkedAt: Date.now() };
  }
}

/** Fetch (or refresh) the verdict for a server's package. */
export function prefetchTrust(serverName: string): Promise<TrustVerdict> | null {
  const target = targets.get(serverName);
  if (!target) return null;
  const cached = verdicts.get(serverName);
  if (cached && Date.now() - cached.checkedAt < TTL_MS) return Promise.resolve(cached);
  const pending = inflight.get(serverName);
  if (pending) return pending;
  const p = fetchVerdict(target)
    .then((v) => {
      verdicts.set(serverName, v);
      return v;
    })
    .finally(() => inflight.delete(serverName));
  inflight.set(serverName, p);
  return p;
}

export interface TrustGateDecision {
  block: boolean;
  reason?: string;
}

/** Synchronous decision from the cached verdict (refreshes in the background when stale). */
export function evaluateTrustGate(serverName: string, config: TrustGateConfig | undefined): TrustGateDecision {
  if (!config) return { block: false };
  const target = targets.get(serverName);
  const onUnscored = config.on_unscored ?? 'block';
  if (!target) {
    return onUnscored === 'block'
      ? { block: true, reason: `Trust gate: cannot tell which package server "${serverName}" runs, so it has no score` }
      : { block: false };
  }
  const verdict = verdicts.get(serverName);
  if (!verdict || Date.now() - verdict.checkedAt >= TTL_MS) void prefetchTrust(serverName);
  if (!verdict || verdict.status !== 'scored') {
    const why = !verdict ? 'score lookup in progress' : verdict.status === 'unscored' ? 'not scored yet' : 'score service unreachable';
    return onUnscored === 'block'
      ? { block: true, reason: `Trust gate: ${target.id} ${why}` }
      : { block: false };
  }
  if ((config.block_on_critical_live_findings ?? true) && verdict.criticalLiveFindings?.length) {
    return { block: true, reason: `Trust gate: live probe of ${target.id} found ${verdict.criticalLiveFindings.slice(0, 2).join('; ')}` };
  }
  if (typeof config.min_score === 'number' && (verdict.score ?? 0) < config.min_score) {
    return { block: true, reason: `Trust gate: ${target.id} scores ${verdict.score}/100, below the policy minimum of ${config.min_score}` };
  }
  if (config.require_scored_version && target.version && verdict.scoredVersion && target.version !== verdict.scoredVersion) {
    return { block: true, reason: `Trust gate: ${target.id}@${target.version} is not the scored release (${verdict.scoredVersion})` };
  }
  return { block: false };
}

/** For tests. */
export function _resetTrustGate(): void {
  targets.clear();
  verdicts.clear();
  inflight.clear();
}

export function _setVerdict(serverName: string, v: TrustVerdict): void {
  verdicts.set(serverName, v);
}
