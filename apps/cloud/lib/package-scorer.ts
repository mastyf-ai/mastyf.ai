/**
 * Package scorer — gathers measurements for one MCP server release from its registry (npm, PyPI or
 * Docker Hub), vulnerability databases, the code scan and (when the scan worker has run it) the
 * live sandbox probe, then hands them to the shared scoring core.
 *
 * Every source used is recorded with its URL and fetch time in the `sources` check, so each number
 * on the score page can be traced back to where it came from.
 */

import type { PackageScoreTier } from './package-score-resolver';
import type { PublishableScoreReport } from './score-report';
import { enrichFromNpm, type NpmEnrichment } from './enrichers/npm-enricher';
import { enrichFromPypi, PypiNotFoundError } from './enrichers/pypi-enricher';
import { enrichFromDocker, DockerNotFoundError, dockerPullCount } from './enrichers/docker-enricher';
import { enrichCves, type CveEnrichment } from './enrichers/cve-enricher';
import { enrichSocket, type SocketEnrichment } from './enrichers/socket-enricher';
import { enrichGitHubAdvisories, type GitHubAdvisoryEnrichment } from './enrichers/github-advisory-enricher';
import { verifyProvenance, type ProvenanceResult } from './enrichers/provenance-verifier';
import { fetchNpmStatTrend, type NpmStatTrend } from './enrichers/npm-stat-enricher.mjs';
import { probePackage, probeArtifacts, type ProbeResult } from './probe/attack-probe.mjs';
import { parsePackageId, registryUrl, type PackageRef } from './package-ref';
import {
  computeScoreV3,
  buildScoreReportV3,
  buildChecksV3,
  buildBreakdownV3,
  buildImprovementPlanV3,
  computeGrade,
  scoreToLevel,
  type ConfidenceV3,
  type DimensionExplanationV3,
  type BreakdownItemV3 as CoreBreakdownItem,
  type ImprovementPlanItemV3,
} from './scoring-core.mjs';

export class NpmPackageNotFoundError extends Error {
  constructor(name: string) { super(`Package not found: ${name}`); }
}

/** Accepts npm names and the pypi:/docker: ids (name kept for existing callers). */
export function isValidNpmPackageName(name: string): boolean {
  return parsePackageId(name) !== null;
}

// ── Public types ──

export type Confidence = ConfidenceV3;
export type DimensionExplanation = DimensionExplanationV3;
export type ScoreBreakdownItem = CoreBreakdownItem;
export type ImprovementPlanItem = ImprovementPlanItemV3;

/** Live sandbox probe output (lib/probe/live-probe.mjs), stamped with when it ran. */
export type LiveProbeResult = Record<string, unknown> & { status: string; ranAt?: string };

export type SourceRecord = {
  name: string;
  url: string;
  fetchedAt: string;
  status: 'ok' | 'degraded' | 'unavailable' | 'not-applicable';
  detail?: string;
};

export type ScoreOptions = {
  /** Result of the live probe for this exact release (from the scan worker). */
  live?: LiveProbeResult | null;
  /** Code-scan finding keys overturned by an upheld maintainer dispute. */
  excludedFindingKeys?: string[];
};

export type ScoreResult = {
  packageName: string;
  version: string;
  score: number;
  grade: string;
  level: string;
  cves: { total: number; critical: number };
  dimensions: Record<string, number | null>;
  dimensionExplanations: Record<string, DimensionExplanation>;
  confidenceMap: Record<string, Confidence>;
  scoreReport: PublishableScoreReport;
  breakdown: {
    positive: ScoreBreakdownItem[];
    negative: ScoreBreakdownItem[];
    neutral: ScoreBreakdownItem[];
  };
  improvementPlan: ImprovementPlanItem[];
  checks: Record<string, unknown>[];
  computedAt: string;
  scanTier: PackageScoreTier;
  serverName: string;
  includesLiveData: boolean;
};

type EnrichmentBundle = {
  npm: NpmEnrichment;
  cves: CveEnrichment;
  socket: SocketEnrichment;
  github: GitHubAdvisoryEnrichment;
  provenance: ProvenanceResult;
  trend: NpmStatTrend | null;
  probe: ProbeResult | null;
  sources: SourceRecord[];
};

const now = () => new Date().toISOString();

function notApplicableCves(name: string): CveEnrichment {
  return {
    packageName: name, cveCount: 0, criticalCveCount: 0, highCveCount: 0, mediumCveCount: 0, lowCveCount: 0,
    maxCvss: 0, newestCveAgeDays: 0, vulnerableDependencyCount: 0, findings: [], status: 'not-applicable',
  };
}

function notApplicableAdvisories(name: string): GitHubAdvisoryEnrichment {
  return {
    packageName: name, advisoryCount: 0, criticalAdvisoryCount: 0, highAdvisoryCount: 0,
    newestAdvisoryAgeDays: 0, advisories: [], status: 'not-applicable',
  };
}

/** Socket.dev covers npm only; elsewhere supply chain is scored from measured signals. */
function noSocket(name: string): SocketEnrichment {
  return {
    packageName: name, socketSupplyChainScore: 0, socketHighAlertCount: 0, socketFeedAvailable: false,
    typoSquatDetected: false, depConfusionDetected: false, highConfidenceMalware: false, malwareSignalCount: 0,
    hasTrustedPublisher: false, provenanceVerified: false, totalToolCount: 0, highRiskToolCount: 0,
    mediumRiskToolCount: 0, source: 'unavailable',
  };
}

function probeSource(probe: ProbeResult | null, url: string): SourceRecord {
  return {
    name: 'Code scan of the published release',
    url,
    fetchedAt: now(),
    status: probe?.status === 'ok' ? 'ok' : 'unavailable',
    detail: probe?.status === 'ok' ? `${probe.filesScanned} files scanned` : probe?.reason,
  };
}

async function gatherNpm(ref: PackageRef): Promise<EnrichmentBundle> {
  let npm: NpmEnrichment;
  try {
    npm = await enrichFromNpm(ref.name);
  } catch (err) {
    if (err instanceof Error && err.message.includes('404')) throw new NpmPackageNotFoundError(ref.id);
    throw err;
  }
  const [cves, github, provenance, trend, probe] = await Promise.all([
    enrichCves(ref.name, npm.version, 'npm'),
    enrichGitHubAdvisories(ref.name, npm.version, 'npm'),
    verifyProvenance(ref.name, npm.version),
    fetchNpmStatTrend(ref.name),
    probePackage(ref.name, npm.version).catch(() => null),
  ]);
  const socket = await enrichSocket(ref.name, npm.dependencyCount, npm.version);
  const enc = encodeURIComponent(ref.name);
  const sources: SourceRecord[] = [
    { name: 'npm registry', url: registryUrl(ref, npm.version), fetchedAt: now(), status: 'ok' },
    { name: 'npm download counts', url: `https://api.npmjs.org/downloads/point/last-week/${ref.name}`, fetchedAt: now(), status: 'ok' },
    { name: 'OSV.dev (version-specific)', url: `https://osv.dev/list?ecosystem=npm&q=${enc}`, fetchedAt: now(), status: cves.status },
    { name: 'GitHub Advisory Database', url: `https://github.com/advisories?query=ecosystem%3Anpm+${enc}`, fetchedAt: now(), status: github.status },
    { name: 'npm provenance (Sigstore)', url: `https://www.npmjs.com/package/${ref.name}/v/${npm.version}#provenance`, fetchedAt: now(), status: provenance.source === 'unavailable' ? 'unavailable' : 'ok' },
    {
      name: 'Socket.dev',
      url: `https://socket.dev/npm/package/${ref.name}/overview/${npm.version}`,
      fetchedAt: now(),
      status: socket.source === 'socket_api' ? 'ok' : 'unavailable',
      detail: socket.source === 'socket_api' ? undefined : 'Not used for this score (no API access); supply chain scored from measured signals.',
    },
    probeSource(probe, `https://unpkg.com/browse/${ref.name}@${npm.version}/`),
  ];
  return { npm, cves, socket, github, provenance, trend, probe, sources };
}

async function gatherPypi(ref: PackageRef): Promise<EnrichmentBundle> {
  let data;
  try {
    data = await enrichFromPypi(ref.name);
  } catch (err) {
    if (err instanceof PypiNotFoundError) throw new NpmPackageNotFoundError(ref.id);
    throw err;
  }
  const v = data.meta.version;
  const [cves, github, probe] = await Promise.all([
    enrichCves(ref.name, v, 'pypi'),
    enrichGitHubAdvisories(ref.name, v, 'pip'),
    probeArtifacts({ packageName: ref.id, version: v, artifacts: data.artifacts }).catch(() => null),
  ]);
  const sources: SourceRecord[] = [
    { name: 'PyPI', url: registryUrl(ref, v), fetchedAt: now(), status: 'ok' },
    { name: 'pypistats.org downloads', url: `https://pypistats.org/packages/${ref.name}`, fetchedAt: now(), status: data.meta.downloadsLast7Days > 0 ? 'ok' : 'degraded' },
    { name: 'OSV.dev (version-specific)', url: `https://osv.dev/list?ecosystem=PyPI&q=${ref.name}`, fetchedAt: now(), status: cves.status },
    { name: 'GitHub Advisory Database', url: `https://github.com/advisories?query=ecosystem%3Apip+${ref.name}`, fetchedAt: now(), status: github.status },
    { name: 'PyPI attestations (PEP 740)', url: `https://pypi.org/project/${ref.name}/${v}/#files`, fetchedAt: now(), status: data.provenance.source === 'unavailable' ? 'unavailable' : 'ok' },
    probeSource(probe, data.artifacts[0]?.url ?? registryUrl(ref, v)),
  ];
  return { npm: data.meta, cves, socket: noSocket(ref.id), github, provenance: data.provenance, trend: null, probe, sources };
}

async function gatherDocker(ref: PackageRef): Promise<EnrichmentBundle> {
  let data;
  try {
    data = await enrichFromDocker(ref.name);
  } catch (err) {
    if (err instanceof DockerNotFoundError) throw new NpmPackageNotFoundError(ref.id);
    throw err;
  }
  const probe = await probeArtifacts({ packageName: ref.id, version: data.meta.version, artifacts: data.artifacts }).catch(() => null);
  const pulls = await dockerPullCount(ref.name);
  const sources: SourceRecord[] = [
    { name: 'Docker Hub', url: registryUrl(ref), fetchedAt: now(), status: 'ok', detail: pulls !== null ? `${pulls.toLocaleString('en-US')} lifetime pulls` : undefined },
    { name: 'Image manifest and config (registry-1.docker.io)', url: registryUrl(ref), fetchedAt: now(), status: data.provenance.source === 'unavailable' ? 'unavailable' : 'ok' },
    { name: 'BuildKit attestations', url: registryUrl(ref), fetchedAt: now(), status: 'ok', detail: `provenance ${data.attestations.provenance ? 'present' : 'absent'}, SBOM ${data.attestations.sbom ? 'present' : 'absent'}` },
    { name: 'Vulnerability databases', url: 'https://osv.dev', fetchedAt: now(), status: 'not-applicable', detail: 'Public vulnerability databases do not index container images.' },
    probeSource(probe, registryUrl(ref)),
  ];
  return {
    npm: data.meta, cves: notApplicableCves(ref.id), socket: noSocket(ref.id), github: notApplicableAdvisories(ref.id),
    provenance: data.provenance, trend: null, probe, sources,
  };
}

function assembleScoreResult(
  ref: PackageRef,
  bundle: EnrichmentBundle,
  scanTier: PackageScoreTier,
  opts: ScoreOptions,
): ScoreResult {
  const { npm, cves, socket, github, provenance, trend, probe } = bundle;
  const live = opts.live ?? null;
  const excludedFindingKeys = opts.excludedFindingKeys ?? [];
  const sources = [...bundle.sources];
  if (live) {
    sources.push({
      name: 'Mastyf live sandbox probe',
      url: '',
      fetchedAt: String(live.ranAt ?? now()),
      status: live.status === 'ok' ? 'ok' : 'unavailable',
      detail: live.status === 'ok' ? undefined : String(live.reason ?? live.status),
    });
  }

  const { score, dimensions, confidenceMap, dimensionExplanations } = computeScoreV3({
    npm, cves, socket, github, provenance, probe, trend, live, excludedFindingKeys,
  });
  const grade = computeGrade(score);
  const scoreReport = buildScoreReportV3({ score, npm, cves, socket, github, provenance, probe, trend, dimensions, live });
  const checks = buildChecksV3({
    score, grade, npm, cves, socket, github, provenance, probe, trend, confidenceMap, live, sources, dimensions,
  });
  const breakdown = buildBreakdownV3({ npm, cves, socket, github, provenance, probe, trend, dimensions });
  const improvementPlan = buildImprovementPlanV3({ npm, cves, socket, provenance, probe, dimensions });

  return {
    packageName: ref.id,
    version: npm.version,
    score,
    grade,
    level: scoreToLevel(score),
    cves: { total: cves.cveCount, critical: cves.criticalCveCount },
    dimensions,
    dimensionExplanations,
    confidenceMap,
    scoreReport,
    breakdown,
    improvementPlan,
    checks,
    computedAt: now(),
    scanTier,
    serverName: ref.name.split('/').pop() ?? ref.name,
    includesLiveData: live?.status === 'ok',
  };
}

async function gather(ref: PackageRef): Promise<EnrichmentBundle> {
  if (ref.ecosystem === 'pypi') return gatherPypi(ref);
  if (ref.ecosystem === 'docker') return gatherDocker(ref);
  return gatherNpm(ref);
}

function refOrThrow(id: string): PackageRef {
  const ref = parsePackageId(id);
  if (!ref) throw new Error('invalid_package_name');
  return ref;
}

/** Registry, vulnerability, supply-chain and code-scan measurements (and a live probe result if supplied). */
export async function scorePackageStatic(id: string, opts: ScoreOptions = {}): Promise<ScoreResult> {
  const ref = refOrThrow(id);
  return assembleScoreResult(ref, await gather(ref), opts.live?.status === 'ok' ? 'live' : 'static', opts);
}

/**
 * Same measurements, requested as a fresh re-scan. The tier is 'live' only when a live sandbox
 * probe result for this release is included; otherwise it is a static (automatic) score.
 */
export async function scorePackageLive(id: string, opts: ScoreOptions = {}): Promise<ScoreResult> {
  const ref = refOrThrow(id);
  return assembleScoreResult(ref, await gather(ref), opts.live?.status === 'ok' ? 'live' : 'static', opts);
}

/** The npm-only metadata needed by the release diff (dependency list) without a full score. */
export type { NpmEnrichment };
