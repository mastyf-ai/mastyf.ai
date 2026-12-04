/**
 * Docker Hub enrichment for containerised MCP servers (e.g. the mcp/* catalog).
 * Public, anonymous APIs only:
 *   hub.docker.com/v2/repositories/<ns>/<repo>[/tags/latest]   repository facts, pulls, digest
 *   auth.docker.io + registry-1.docker.io                        manifests, image config, layers
 * The version is the digest `latest` points at. The image config gives runtime facts (user,
 * entrypoint, ports, labels); BuildKit attestation manifests show whether provenance/SBOM were
 * published; the application layers are handed to the code scan.
 */
import type { NpmEnrichment } from './npm-enricher';
import type { ProvenanceResult } from './provenance-verifier';
import type { ProbeArtifact } from '../probe/attack-probe.mjs';

const TIMEOUT_MS = 10_000;
const REGISTRY = 'https://registry-1.docker.io/v2';
const LAYER_BUDGET_BYTES = 40 * 1024 * 1024;
const MAX_LAYER_BYTES = 25 * 1024 * 1024;

export class DockerNotFoundError extends Error {}

const INDEX_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

type Descriptor = {
  mediaType: string;
  digest: string;
  size: number;
  platform?: { os?: string; architecture?: string };
  annotations?: Record<string, string>;
};

async function json<T>(url: string, headers?: Record<string, string>): Promise<{ status: number; body: T | null }> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { status: res.status, body: null };
    return { status: res.status, body: (await res.json()) as T };
  } catch {
    return { status: 0, body: null };
  }
}

function daysSince(iso?: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

async function pullToken(repo: string): Promise<string | null> {
  const r = await json<{ token?: string }>(
    `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`,
  );
  return r.body?.token ?? null;
}

const APP_ROOT_RE = /^(?:app|src|srv|opt|home|workspace|code|usr\/src\/app|usr\/local\/lib\/node_modules|usr\/lib\/node_modules)\//;
const DEP_DIR_RE = /(?:^|\/)(?:site-packages|dist-packages|node_modules)\/((?:@[^/]+\/)?[^/]+)/g;

/**
 * Which files in an image layer are the MCP server's own code: application directories, minus
 * third-party dependencies. Inside site-packages / node_modules only packages named like an MCP
 * server are kept (not the MCP SDK itself, which every server includes).
 */
export function imageCodeFilter(path: string): boolean {
  if (/__pycache__\//.test(path) || !APP_ROOT_RE.test(path)) return false;
  // The innermost dependency directory decides (a server's own nested node_modules are deps).
  const deps = [...path.matchAll(DEP_DIR_RE)];
  if (!deps.length) return true;
  const pkg = deps[deps.length - 1]![1]!.toLowerCase();
  if (pkg === 'mcp' || pkg.endsWith('.dist-info') || pkg === '@modelcontextprotocol/sdk') return false;
  return /mcp|^@modelcontextprotocol\//.test(pkg);
}

export type DockerEnrichment = {
  meta: NpmEnrichment;
  provenance: ProvenanceResult;
  artifacts: ProbeArtifact[];
  attestations: { provenance: boolean; sbom: boolean };
};

export async function enrichFromDocker(repo: string): Promise<DockerEnrichment> {
  const hub = await json<{
    description?: string;
    full_description?: string;
    pull_count?: number;
    last_updated?: string;
    date_registered?: string;
    namespace?: string;
  }>(`https://hub.docker.com/v2/repositories/${repo}/`);
  if (hub.status === 404) throw new DockerNotFoundError(repo);
  if (!hub.body) throw new Error(`Docker Hub returned ${hub.status} for ${repo}`);
  const tag = await json<{ digest?: string; last_pushed?: string; tag_last_pushed?: string }>(
    `https://hub.docker.com/v2/repositories/${repo}/tags/latest`,
  );
  const digest = tag.body?.digest;
  if (!digest) throw new DockerNotFoundError(repo);

  const token = await pullToken(repo);
  const auth: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const index = await json<{ manifests?: Descriptor[]; layers?: Descriptor[]; config?: Descriptor }>(
    `${REGISTRY}/${repo}/manifests/${digest}`,
    { ...auth, Accept: INDEX_TYPES },
  );

  // Pick linux/amd64 from a multi-platform index; BuildKit stores attestations as extra manifests.
  let manifest = index.body;
  const attestations = { provenance: false, sbom: false };
  const architectures: string[] = [];
  if (index.body?.manifests) {
    for (const m of index.body.manifests) {
      if (m.annotations?.['vnd.docker.reference.type'] === 'attestation-manifest') {
        const att = await json<{ layers?: Descriptor[] }>(`${REGISTRY}/${repo}/manifests/${m.digest}`, {
          ...auth,
          Accept: INDEX_TYPES,
        });
        for (const l of att.body?.layers ?? []) {
          const kind = l.annotations?.['in-toto.io/predicate-type'] ?? '';
          if (/slsa\.dev\/provenance/.test(kind)) attestations.provenance = true;
          if (/spdx|cyclonedx/i.test(kind)) attestations.sbom = true;
        }
      } else if (m.platform?.architecture && m.platform.architecture !== 'unknown') {
        architectures.push(m.platform.architecture);
      }
    }
    const amd64 = index.body.manifests.find((m) => m.platform?.os === 'linux' && m.platform?.architecture === 'amd64') ??
      index.body.manifests.find((m) => m.platform?.os === 'linux');
    manifest = amd64
      ? (await json<{ layers?: Descriptor[]; config?: Descriptor }>(`${REGISTRY}/${repo}/manifests/${amd64.digest}`, {
          ...auth,
          Accept: INDEX_TYPES,
        })).body
      : null;
  }

  const configDesc = manifest?.config;
  const config = configDesc
    ? (await json<{
        created?: string;
        config?: {
          User?: string;
          Entrypoint?: string[] | null;
          Cmd?: string[] | null;
          ExposedPorts?: Record<string, unknown>;
          Labels?: Record<string, string> | null;
        };
      }>(`${REGISTRY}/${repo}/blobs/${configDesc.digest}`, auth)).body
    : null;
  const labels = config?.config?.Labels ?? {};
  const user = config?.config?.User ?? '';
  const layers = manifest?.layers ?? [];
  const sizeBytes = layers.reduce((t, l) => t + (l.size || 0), 0);

  // Application code sits in the top layers; scan from the top down within a byte budget.
  const artifacts: ProbeArtifact[] = [];
  let budget = LAYER_BUDGET_BYTES;
  for (const l of [...layers].reverse()) {
    if (!/tar\+gzip|tar\.gzip|diff\.tar\.gzip/.test(l.mediaType) || l.size > MAX_LAYER_BYTES || l.size > budget) continue;
    budget -= l.size;
    artifacts.push({
      url: `${REGISTRY}/${repo}/blobs/${l.digest}`,
      kind: 'tgz',
      headers: auth,
      include: imageCodeFilter,
    });
    if (artifacts.length >= 4) break;
  }

  const source = labels['org.opencontainers.image.source'] ?? '';
  const description = hub.body.description ?? '';
  const meta: NpmEnrichment = {
    packageName: `docker:${repo}`,
    version: digest,
    description,
    homepage: labels['org.opencontainers.image.url'] ?? '',
    repository: source,
    license: labels['org.opencontainers.image.licenses'] ?? 'unknown',
    maintainers: [hub.body.namespace ?? repo.split('/')[0]!],
    // Docker Hub publishes a lifetime pull count only; there is no 7- or 30-day figure.
    downloadsLast30Days: 0,
    downloadsLast7Days: 0,
    packageAgeDays: daysSince(hub.body.date_registered),
    lastPublishedDays: daysSince(tag.body?.tag_last_pushed ?? tag.body?.last_pushed ?? config?.created ?? hub.body.last_updated),
    dependencyCount: 0,
    hasReadme: (hub.body.full_description ?? '').length > 40,
    hasKeywords: false,
    keywords: [],
    ecosystem: 'docker',
    dependencies: [],
    container: {
      runsAsRoot: user === '' || user === '0' || user === 'root' || user.startsWith('0:') || user.startsWith('root:'),
      user,
      entrypoint: [...(config?.config?.Entrypoint ?? []), ...(config?.config?.Cmd ?? [])],
      exposedPorts: Object.keys(config?.config?.ExposedPorts ?? {}),
      sourceLabel: source,
      sizeBytes,
      architectures,
    },
    integrity: digest,
  };

  return {
    meta,
    provenance: {
      packageName: `docker:${repo}`,
      version: digest,
      provenanceVerified: attestations.provenance,
      provenanceAvailable: Boolean(index.body),
      slsaLevel: attestations.provenance ? 1 : 0,
      source: index.body ? 'npm_registry' : 'unavailable',
    },
    artifacts,
    attestations,
  };
}

/** Lifetime pulls, kept apart from the download fields (which mean "recent" for npm and PyPI). */
export async function dockerPullCount(repo: string): Promise<number | null> {
  const r = await json<{ pull_count?: number }>(`https://hub.docker.com/v2/repositories/${repo}/`);
  return r.body?.pull_count ?? null;
}
