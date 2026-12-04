/**
 * PyPI enrichment for Python MCP servers. Public APIs only, no keys:
 *   pypi.org/pypi/<name>/json                      release metadata and files
 *   pypistats.org/api/packages/<name>/recent       download counts
 *   pypi.org/integrity/<name>/<ver>/<file>/provenance   PEP 740 attestations (Trusted Publishing)
 * The result uses the same shape as the npm enrichment so the scoring core is shared.
 */
import type { NpmEnrichment } from './npm-enricher';
import type { ProvenanceResult } from './provenance-verifier';
import type { ProbeArtifact } from '../probe/attack-probe.mjs';

const TIMEOUT_MS = 8000;

export class PypiNotFoundError extends Error {}

type PypiFile = {
  filename: string;
  packagetype: 'sdist' | 'bdist_wheel' | string;
  url: string;
  size: number;
  upload_time_iso_8601: string;
  digests?: { sha256?: string };
};

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (!res.ok) return { status: res.status, body: null };
    return { status: res.status, body: (await res.json()) as T };
  } catch {
    return { status: 0, body: null };
  }
}

function daysSince(iso?: string): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function emailsFrom(field?: string | null): string[] {
  if (!field) return [];
  return [...field.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((m) => m[0].toLowerCase());
}

export type PypiEnrichment = {
  meta: NpmEnrichment;
  provenance: ProvenanceResult;
  artifacts: ProbeArtifact[];
};

export async function enrichFromPypi(name: string): Promise<PypiEnrichment> {
  const { status, body: doc } = await getJson<{
    info: Record<string, unknown> & { version: string };
    releases: Record<string, PypiFile[]>;
    urls: PypiFile[];
  }>(`https://pypi.org/pypi/${name}/json`);
  if (status === 404) throw new PypiNotFoundError(name);
  if (!doc) throw new Error(`PyPI returned ${status} for ${name}`);

  const info = doc.info;
  const version = info.version;
  const files = doc.urls ?? doc.releases?.[version] ?? [];
  const firstUploads = Object.values(doc.releases ?? {})
    .flat()
    .map((f) => f.upload_time_iso_8601)
    .filter(Boolean)
    .sort();
  const releasedAt = files.map((f) => f.upload_time_iso_8601).sort()[0];

  const requires = Array.isArray(info.requires_dist) ? (info.requires_dist as string[]) : [];
  // Runtime dependencies only: entries guarded by `extra == ...` are optional.
  const dependencies = requires.filter((r) => !/extra\s*==/.test(r)).map((r) => r.split(';')[0]!.trim()).sort();

  const urls = (info.project_urls ?? {}) as Record<string, string>;
  const repo =
    Object.entries(urls).find(([k, v]) => /source|repo|code|github/i.test(k) || /github\.com|gitlab\.com/.test(v))?.[1] ?? '';
  const keywords = String(info.keywords ?? '')
    .split(/[,\s]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const license = String(info.license_expression || info.license || '').split('\n')[0]!.slice(0, 80) ||
    ((info.classifiers as string[] | undefined) ?? []).find((c) => c.startsWith('License ::'))?.split('::').pop()?.trim() ||
    'unknown';
  const maintainers = [info.maintainer, info.author].map((x) => String(x ?? '').trim()).filter(Boolean);

  const stats = await getJson<{ data?: { last_week?: number; last_month?: number } }>(
    `https://pypistats.org/api/packages/${name}/recent`,
  );

  // Trusted Publishing attestations (PEP 740), checked on the files of this release.
  let attested = false;
  let attestationChecked = false;
  for (const f of files.slice(0, 3)) {
    const r = await getJson<{ attestation_bundles?: unknown[] }>(
      `https://pypi.org/integrity/${name}/${version}/${encodeURIComponent(f.filename)}/provenance`,
    );
    if (r.status === 200 || r.status === 404) attestationChecked = true;
    if (r.body?.attestation_bundles?.length) {
      attested = true;
      break;
    }
  }

  // Scan the sdist (full source) when there is one, else the wheels (the code that is installed).
  const sdist = files.find((f) => f.packagetype === 'sdist' && /\.tar\.gz$/.test(f.filename));
  const wheel = files.find((f) => f.packagetype === 'bdist_wheel');
  const artifacts: ProbeArtifact[] = [];
  if (sdist) artifacts.push({ url: sdist.url, kind: 'tgz', strip: /^[^/]+\// });
  else if (wheel) artifacts.push({ url: wheel.url, kind: 'zip' });

  const meta: NpmEnrichment = {
    packageName: `pypi:${name}`,
    version,
    description: String(info.summary ?? ''),
    homepage: String(info.home_page || urls.Homepage || urls.homepage || ''),
    repository: repo,
    license,
    maintainers,
    downloadsLast30Days: stats.body?.data?.last_month ?? 0,
    downloadsLast7Days: stats.body?.data?.last_week ?? 0,
    packageAgeDays: daysSince(firstUploads[0]),
    lastPublishedDays: daysSince(releasedAt),
    dependencyCount: dependencies.length,
    hasReadme: typeof info.description === 'string' && (info.description as string).length > 40,
    hasKeywords: keywords.length > 0,
    keywords,
    ecosystem: 'pypi',
    dependencies,
    contactEmails: [...emailsFrom(info.author_email as string), ...emailsFrom(info.maintainer_email as string)],
    integrity: (sdist ?? wheel)?.digests?.sha256 ? `sha256-${(sdist ?? wheel)!.digests!.sha256}` : undefined,
  };

  return {
    meta,
    provenance: {
      packageName: `pypi:${name}`,
      version,
      provenanceVerified: attested,
      provenanceAvailable: attestationChecked,
      // A PEP 740 attestation binds the file to the build workflow that published it (SLSA build L1+).
      slsaLevel: attested ? 1 : 0,
      source: attestationChecked ? 'pypi_integrity' : 'unavailable',
    },
    artifacts,
  };
}
