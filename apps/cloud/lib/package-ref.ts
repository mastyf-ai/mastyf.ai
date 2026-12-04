/**
 * One identifier per scored MCP server, across registries. It is what the score cache, history,
 * subscriptions and disputes are keyed by, and what appears in /certified/<id> URLs.
 *
 *   npm      @scope/name or name                (unchanged, so existing scores and badges keep working)
 *   PyPI     pypi:<normalized-name>             (PEP 503 normalization)
 *   Docker   docker:<namespace>/<repository>    (Docker Hub; "docker:fetch" means docker:library/fetch)
 */

export type Ecosystem = 'npm' | 'pypi' | 'docker';

export type PackageRef = {
  ecosystem: Ecosystem;
  /** Name inside its registry: "@scope/x", "mcp-server-fetch", "mcp/fetch". */
  name: string;
  /** Canonical id used as package_name in storage and in URLs. */
  id: string;
};

const NPM_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
const PYPI_RE = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i;
const DOCKER_PART_RE = /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/;

export function normalizePypiName(name: string): string {
  return name.trim().toLowerCase().replace(/[-_.]+/g, '-');
}

export function parsePackageId(input: string): PackageRef | null {
  const raw = input.trim();
  if (!raw || raw.length > 214) return null;
  const m = /^(npm|pypi|pip|docker):(.+)$/i.exec(raw);
  const prefix = m?.[1]?.toLowerCase();
  const rest = m ? m[2]!.trim() : raw;

  if (!prefix || prefix === 'npm') {
    return NPM_RE.test(rest) ? { ecosystem: 'npm', name: rest, id: rest } : null;
  }
  if (prefix === 'pypi' || prefix === 'pip') {
    if (!PYPI_RE.test(rest)) return null;
    const name = normalizePypiName(rest);
    return { ecosystem: 'pypi', name, id: `pypi:${name}` };
  }
  const repo = rest.toLowerCase().replace(/^(?:docker\.io|index\.docker\.io|registry-1\.docker\.io)\//, '');
  const parts = repo.split('/');
  if (parts.length > 2 || !parts.every((p) => DOCKER_PART_RE.test(p))) return null;
  const name = parts.length === 1 ? `library/${parts[0]}` : repo;
  return { ecosystem: 'docker', name, id: `docker:${name}` };
}

export function isValidPackageId(input: string): boolean {
  return parsePackageId(input) !== null;
}

export const ECOSYSTEM_LABEL: Record<Ecosystem, string> = { npm: 'npm', pypi: 'PyPI', docker: 'Docker Hub' };

/** Where a person can see the package itself. */
export function registryUrl(ref: PackageRef, version?: string): string {
  if (ref.ecosystem === 'pypi') {
    return `https://pypi.org/project/${ref.name}/${version ? `${version}/` : ''}`;
  }
  if (ref.ecosystem === 'docker') {
    const [ns, repo] = ref.name.split('/');
    return ns === 'library' ? `https://hub.docker.com/_/${repo}` : `https://hub.docker.com/r/${ref.name}`;
  }
  return `https://www.npmjs.com/package/${ref.name}${version ? `/v/${version}` : ''}`;
}

/** A link to one file (and line) of the scored release, where the registry offers a browser. */
export function fileUrl(ref: PackageRef, version: string, file: string, line?: number): string | null {
  if (!file) return null;
  if (ref.ecosystem === 'npm') {
    return `https://unpkg.com/browse/${ref.name}@${version}/${file}${line ? `#L${line}` : ''}`;
  }
  if (ref.ecosystem === 'pypi') {
    return `https://inspector.pypi.io/project/${ref.name}/${version}/`;
  }
  return null;
}

/** Install command for the scored release, pinned so it matches what was scored. */
export function installCommand(ref: PackageRef, version: string): string {
  if (ref.ecosystem === 'pypi') return `uvx ${ref.name}==${version}`;
  if (ref.ecosystem === 'docker') {
    const image = ref.name.startsWith('library/') ? ref.name.slice(8) : ref.name;
    return `docker run -i --rm ${image}@${version}`;
  }
  return `npx -y ${ref.name}@${version}`;
}
