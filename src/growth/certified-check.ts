/**
 * `mastyf-ai check`: the MCP servers on this machine (or in a repo), checked against Mastyf
 * Certified's public scores. One request, read from Certified's database; a server it has never
 * seen is queued and scored overnight. Free, no key.
 */
import type { CloudLink } from './cloud.js';
import { cloudFetch } from './cloud.js';
import type { PackageUse } from './package-id.js';

export interface CertifiedResult {
  query: string;
  id: string | null;
  status: 'scored' | 'queued' | 'invalid';
  score: number | null;
  grade: string | null;
  scoredVersion: string | null;
  latestVersion: string | null;
  outdated: boolean;
  pinnedVersion: string | null;
  pinnedBehind: boolean;
  cves: { total: number; critical: number; high: number } | null;
  liveProbe: string | null;
  criticalLiveFindings: string[];
  computedAt: string | null;
  url: string | null;
}

export async function lookupCertified(
  link: CloudLink,
  pkgs: PackageUse[],
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; results: Map<string, CertifiedResult> } | { ok: false; error: string }> {
  const unique = [...new Map(pkgs.map((p) => [`${p.id}@${p.version ?? ''}`, p])).values()];
  const results = new Map<string, CertifiedResult>();
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const r = await cloudFetch<{ results: CertifiedResult[] }>(link, '/api/v1/certified/lookup', {
      body: { packages: chunk.map((p) => ({ id: p.id, version: p.version })) },
      timeoutMs: 12_000,
      fetchImpl,
    });
    if (!r.ok) return { ok: false, error: r.error };
    chunk.forEach((p, j) => {
      const res = r.body.results[j];
      if (res) results.set(`${p.id}@${p.version ?? ''}`, res);
    });
  }
  return { ok: true, results };
}

export const resultKey = (p: PackageUse) => `${p.id}@${p.version ?? ''}`;

export type Concern = 'critical-cve' | 'critical-live' | 'low-grade' | 'outdated-pin' | 'high-cve';

/** What deserves attention in one result, most serious first. */
export function concerns(r: CertifiedResult | undefined): Concern[] {
  if (!r || r.status !== 'scored') return [];
  const out: Concern[] = [];
  if ((r.cves?.critical ?? 0) > 0) out.push('critical-cve');
  if (r.criticalLiveFindings.length > 0) out.push('critical-live');
  if (r.grade && /^[DF]/.test(r.grade)) out.push('low-grade');
  if ((r.cves?.high ?? 0) > 0) out.push('high-cve');
  if (r.pinnedBehind) out.push('outdated-pin');
  return out;
}

export const CONCERN_TEXT: Record<Concern, string> = {
  'critical-cve': 'critical known vulnerability',
  'critical-live': 'critical behaviour in the live sandbox',
  'low-grade': 'low Certified grade',
  'high-cve': 'high-severity known vulnerability',
  'outdated-pin': 'pinned to an older release',
};

/** Grade order for --fail-under. */
const GRADES = ['F', 'D', 'C', 'B', 'A', 'A+'];
export function gradeBelow(grade: string | null, floor: string): boolean {
  if (!grade) return false;
  const g = GRADES.indexOf(grade.trim().toUpperCase());
  const f = GRADES.indexOf(floor.trim().toUpperCase());
  return g >= 0 && f >= 0 && g < f;
}
