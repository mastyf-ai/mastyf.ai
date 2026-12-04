import { parsePackageId } from './package-ref';

/**
 * The version a registry currently calls latest: npm's `latest` dist-tag, PyPI's current release,
 * or the digest Docker Hub's `latest` tag points at (images are re-pushed under the same tag, so
 * the digest is the version). Every score the Certified pages show
 * must be for this version: a cached score, an attestation or an advisory for an older release
 * says nothing about what people install today.
 *
 * Lookups use npm's abbreviated metadata, are remembered for a few minutes, and return null when
 * npm cannot be reached so callers can fall back instead of failing the page.
 */

const REGISTRY = 'https://registry.npmjs.org';
const TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 4000;

const memo = new Map<string, { version: string | null; ts: number }>();
const inflight = new Map<string, Promise<string | null>>();

function registryUrl(packageName: string): string {
  // Scoped names keep the "@" and encode the slash: @scope%2fname
  return `${REGISTRY}/${packageName.replace('/', '%2f')}`;
}

async function fetchLatest(packageId: string): Promise<string | null> {
  const ref = parsePackageId(packageId);
  if (!ref) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    if (ref.ecosystem === 'pypi') {
      const res = await fetch(`https://pypi.org/pypi/${ref.name}/json`, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) return null;
      const doc = (await res.json()) as { info?: { version?: string } };
      return doc.info?.version || null;
    }
    if (ref.ecosystem === 'docker') {
      const res = await fetch(`https://hub.docker.com/v2/repositories/${ref.name}/tags/latest`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const doc = (await res.json()) as { digest?: string };
      return typeof doc.digest === 'string' && doc.digest.startsWith('sha256:') ? doc.digest : null;
    }
    const res = await fetch(registryUrl(ref.name), {
      headers: { Accept: 'application/vnd.npm.install-v1+json' },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as { 'dist-tags'?: Record<string, string> };
    const latest = doc['dist-tags']?.latest;
    return typeof latest === 'string' && latest ? latest : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLatestVersion(packageName: string): Promise<string | null> {
  const hit = memo.get(packageName);
  if (hit && Date.now() - hit.ts < TTL_MS) return hit.version;
  const pending = inflight.get(packageName);
  if (pending) return pending;

  const p = fetchLatest(packageName)
    .then((version) => {
      // Only remember answers; a failed lookup is retried next time.
      if (version) memo.set(packageName, { version, ts: Date.now() });
      return version;
    })
    .finally(() => inflight.delete(packageName));
  inflight.set(packageName, p);
  return p;
}

/** Latest versions for many packages, a few registry calls at a time. */
export async function getLatestVersions(
  packageNames: string[],
  concurrency = 8,
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const queue = [...new Set(packageNames)];
  async function worker() {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      out.set(name, await getLatestVersion(name));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return out;
}

/**
 * True when a score for `version` may be shown, given npm's current latest.
 * An unknown latest (npm unreachable) keeps what we have rather than blanking the page.
 */
export function isCurrentVersion(version: string, latest: string | null): boolean {
  return latest === null || version === latest;
}

/** For tests. */
export function _resetLatestVersionMemo(): void {
  memo.clear();
  inflight.clear();
}
