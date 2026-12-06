/**
 * Which published package an MCP server entry runs, in Certified's id format:
 *   npm    @scope/name | name          (npx, bunx, pnpm dlx, yarn dlx)
 *   PyPI   pypi:<name>                 (uvx, uv tool run, pipx run)
 *   Docker docker:<namespace>/<repo>   (docker/podman run)
 * Local scripts, URLs and anything else return null: there is nothing public to look up.
 */

export interface PackageUse {
  id: string;
  /** The pinned version, when the entry pins one. */
  version: string | null;
}

type Entry = { command?: unknown; args?: unknown; url?: unknown } | null | undefined;

const base = (cmd: string) => cmd.replace(/\\/g, '/').split('/').pop()!.replace(/\.(cmd|exe|bat)$/i, '').toLowerCase();

function npmSpec(spec: string): PackageUse | null {
  const m = /^((?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*)(?:@(.+))?$/i.exec(spec.trim());
  if (!m) return null;
  const version = m[2] && !/^(latest|next)$/i.test(m[2]) ? m[2] : null;
  return { id: m[1]!.toLowerCase(), version };
}

function pypiSpec(spec: string): PackageUse | null {
  const m = /^([a-z0-9][a-z0-9._-]*)(?:\[[^\]]*\])?(?:(?:==|@)([^\s,;]+))?$/i.exec(spec.trim());
  if (!m) return null;
  const name = m[1]!.toLowerCase().replace(/[-_.]+/g, '-');
  return { id: `pypi:${name}`, version: m[2] && m[2] !== 'latest' ? m[2] : null };
}

function dockerSpec(image: string): PackageUse | null {
  let ref = image.trim().toLowerCase();
  if (!ref || ref.includes('@sha256:')) ref = ref.split('@')[0]!;
  ref = ref.replace(/^(?:docker\.io|index\.docker\.io|registry-1\.docker\.io)\//, '');
  // Another registry (ghcr.io/…, quay.io/…): not on Docker Hub.
  if (/^[^/]+\.[^/]+\//.test(ref) || /^localhost(:\d+)?\//.test(ref)) return null;
  const [repo, tag] = ref.split(':') as [string, string | undefined];
  const parts = repo.split('/');
  if (parts.length > 2 || !parts.every((p) => /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/.test(p))) return null;
  return { id: `docker:${parts.length === 1 ? `library/${repo}` : repo}`, version: tag && tag !== 'latest' ? tag : null };
}

/** Flags of `docker run` that take a value, so the value is not mistaken for the image. */
const DOCKER_VALUE_FLAGS = new Set([
  '-e', '--env', '-v', '--volume', '--name', '--network', '--net', '-p', '--publish', '--mount', '--entrypoint',
  '-w', '--workdir', '-u', '--user', '--env-file', '--label', '-l', '--platform', '--memory', '-m', '--cpus',
  '--add-host', '--hostname', '-h', '--pull', '--restart', '--log-driver', '--cap-add', '--cap-drop', '--device',
  '--security-opt', '--tmpfs', '--ulimit', '--init-path', '--runtime', '--shm-size', '--ipc', '--pid', '--dns',
]);

export function packageFromEntry(entry: Entry): PackageUse | null {
  if (!entry || typeof entry !== 'object' || typeof entry.command !== 'string') return null;
  const cmd = base(entry.command);
  const args = (Array.isArray(entry.args) ? entry.args : []).map((a) => String(a));

  const firstPositional = (list: string[], skipWithValue = new Set<string>()) => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (a === '--') return list[i + 1] ?? null;
      if (a.startsWith('-')) {
        if (skipWithValue.has(a)) i++;
        continue;
      }
      return a;
    }
    return null;
  };

  if (cmd === 'npx' || cmd === 'bunx') {
    const pIdx = args.findIndex((a) => a === '-p' || a === '--package');
    const spec = pIdx >= 0 ? args[pIdx + 1] : firstPositional(args);
    return spec ? npmSpec(spec.startsWith('--package=') ? spec.slice(10) : spec) : null;
  }
  if ((cmd === 'pnpm' || cmd === 'yarn') && args[0] === 'dlx') {
    const spec = firstPositional(args.slice(1));
    return spec ? npmSpec(spec) : null;
  }
  if (cmd === 'npm' && (args[0] === 'exec' || args[0] === 'x')) {
    const spec = firstPositional(args.slice(1));
    return spec ? npmSpec(spec) : null;
  }
  if (cmd === 'uvx' || (cmd === 'uv' && args[0] === 'tool' && args[1] === 'run') || (cmd === 'pipx' && args[0] === 'run')) {
    const rest = cmd === 'uvx' ? args : cmd === 'uv' ? args.slice(2) : args.slice(1);
    const from = rest.findIndex((a) => a === '--from' || a === '--spec');
    const spec = from >= 0 ? rest[from + 1] : firstPositional(rest, new Set(['--python', '--with', '-p', '--index-url', '--index']));
    return spec ? pypiSpec(spec) : null;
  }
  if ((cmd === 'docker' || cmd === 'podman') && args[0] === 'run') {
    const image = firstPositional(args.slice(1), DOCKER_VALUE_FLAGS);
    return image ? dockerSpec(image) : null;
  }
  return null;
}
