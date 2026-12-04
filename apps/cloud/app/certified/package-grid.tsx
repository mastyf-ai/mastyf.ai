'use client';

import { useState, useEffect, useCallback } from 'react';
import { freshnessLabel } from '@/lib/freshness';
import Link from 'next/link';
import { computeTrustGrade, trustGradeColor } from '@/lib/trust-badge-grade';
import {
  mergePackageData,
  formatDownloads,
  formatDays,
} from '@/lib/package-data-merge';

type Package = {
  id: string;
  packageName: string;
  version: string;
  scanTier: string;
  score: number;
  grade: string;
  level: string;
  scoreReport: { categories?: Array<{ name: string; score: number; weight?: number; findings?: string[] }> };
  checks: unknown[];
  computedAt: string;
  expiresAt: string;
};

/** A package whose stored score is for an older release; npm's latest is being scored. */
type PendingPackage = {
  id: string;
  packageName: string;
  version: string;
  outdated: true;
  scoredVersion: string;
};

type ListedPackage = Package | PendingPackage;

function PendingCard({ pkg }: { pkg: PendingPackage }) {
  return (
    <Link
      href={`/certified/${encodeURIComponent(pkg.packageName)}`}
      className="certified-package-card card-elevated certified-package-card-pending"
      title={`Earlier score was for v${pkg.scoredVersion}. Open to score v${pkg.version} now.`}
    >
      <div className="certified-card-header">
        <span className="certified-package-name">{pkg.packageName}</span>
        <span className="certified-card-version">v{pkg.version}</span>
      </div>
      <p className="certified-card-description">
        New release since the last score (v{pkg.scoredVersion}). Open it to see the score for
        v{pkg.version}.
      </p>
      <div className="certified-package-footer">
        <span className="certified-card-meta">
          <span className="certified-freshness moderate">Score pending →</span>
        </span>
      </div>
    </Link>
  );
}

function daysSince(dateStr: string): number {
  const then = new Date(dateStr).getTime();
  const now = Date.now();
  return Math.max(0, Math.floor((now - then) / (1000 * 60 * 60 * 24)));
}


function freshnessClass(days: number): string {
  if (days <= 30) return 'fresh';
  if (days <= 90) return 'moderate';
  return 'stale';
}

function getPillarScores(scoreReport: {
  categories?: Array<{ name: string; score: number }>;
}) {
  const cats = scoreReport.categories ?? [];
  const find = (names: string[]) => {
    const found = cats.find((c) => names.some((n) => c.name.toLowerCase().includes(n.toLowerCase())));
    return found?.score ?? null; // no category, no number: never a default
  };

  return {
    supplyChain: find(['supply chain', 'cve posture']),
    interfaceSecurity: find(['tool capability']),
    runtimeBehavior: find(['behavioral integrity']),
    operationalTrust: find(['freshness', 'hygiene', 'license', 'download']),
  };
}

function pillarTitle(name: string, score: number | null): string {
  return score === null ? `${name}: not measured` : `${name}: ${score}/100`;
}

function pillarColor(score: number | null): string {
  if (score === null) return 'var(--muted, #888)';
  if (score >= 80) return 'var(--ok)';
  if (score >= 60) return 'var(--info)';
  if (score >= 40) return 'var(--accent)';
  return 'var(--critical)';
}

function riskLabel(score: number): { label: string; color: string } {
  if (score >= 85) return { label: 'Enterprise Ready', color: 'var(--ok)' };
  if (score >= 65) return { label: 'Production Ready', color: 'var(--info)' };
  if (score >= 40) return { label: 'Proceed with Caution', color: 'var(--accent)' };
  return { label: 'Critical Risk', color: 'var(--critical)' };
}

/**
 * Which data sources actually answered for this score, read from the stored checks.
 * Shown as a count instead of an invented confidence percentage.
 */
function sourcesAnswered(checks: unknown[]): { answered: number; total: number; missing: string[] } {
  const by = new Map<string, Record<string, unknown>>();
  for (const check of checks) {
    if (typeof check === 'object' && check !== null && typeof (check as { id?: unknown }).id === 'string') {
      by.set((check as { id: string }).id, check as Record<string, unknown>);
    }
  }
  const sources: Array<[string, boolean]> = [
    ['npm registry', by.has('npm-metadata')],
    ['vulnerability databases', by.has('cve-scan') && by.get('cve-scan')!.status !== 'unavailable'],
    ['Socket supply chain', by.get('supply-chain')?.source === 'socket_api'],
    ['code scan', by.get('behavioral-probe')?.status === 'ok'],
    ['live sandbox probe', by.get('live-probe')?.status === 'ok'],
  ];
  return {
    answered: sources.filter(([, ok]) => ok).length,
    total: sources.length,
    missing: sources.filter(([, ok]) => !ok).map(([n]) => n),
  };
}

function formatMaxCvss(cves: { maxCvss?: number }): string {
  return cves.maxCvss && cves.maxCvss > 0 ? cves.maxCvss.toFixed(1) : '';
}

function PackageCard({ pkg }: { pkg: Package }) {
  const grade = pkg.grade || computeTrustGrade(pkg.score);
  const data = mergePackageData(
    pkg.scoreReport as never,
    pkg.checks,
    pkg.score,
    grade,
    pkg.level,
    pkg.version,
  );
  const pillars = getPillarScores(pkg.scoreReport);
  const sources = sourcesAnswered(pkg.checks);
  const freshness = daysSince(pkg.computedAt);
  const risk = riskLabel(pkg.score);
  const maxCvss = formatMaxCvss(data.cves);

  return (
    <Link
      href={`/certified/${encodeURIComponent(pkg.packageName)}`}
      className="certified-package-card card-elevated"
    >
      <div className="certified-card-header">
        <span className="certified-package-name">{pkg.packageName}</span>
        <span className="certified-card-version" title={pkg.version}>{pkg.version.startsWith('sha256:') ? pkg.version.slice(7, 19) : `v${pkg.version}`}</span>
      </div>

      <div className="certified-card-risk-label" style={{ color: risk.color }}>
        {risk.label}
      </div>

      {data.description && (
        <p className="certified-card-description">
          {data.description.length > 80
            ? data.description.substring(0, 80) + '...'
            : data.description}
        </p>
      )}

      <div className="certified-card-stats">
        {data.downloads !== undefined && data.downloads > 0 && (
          <span className="certified-stat" title="Weekly downloads">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            {formatDownloads(data.downloads)}/wk
          </span>
        )}
        {data.cves.total > 0 ? (
          <span className="certified-stat certified-stat-vuln" title={`${data.cves.total} CVEs`}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            {data.cves.total} CVE{data.cves.total !== 1 ? 's' : ''}
            {maxCvss && (
              <span className="certified-stat-cvss"> (CVSS {maxCvss})</span>
            )}
          </span>
        ) : (
          <span className="certified-stat certified-stat-clean" title="No known CVEs">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            No CVEs
          </span>
        )}
        {data.license && data.license !== 'unknown' && (
          <span className="certified-stat certified-stat-license" title={`License: ${data.license}`}>
            {data.license}
          </span>
        )}
        {data.cveFree === false && (
          <span className="certified-stat certified-stat-critical" title="CVE-free check failed">
            CVE check fail
          </span>
        )}
      </div>

      <div className="certified-card-pillars">
        <span className="certified-pillar" title={pillarTitle('Supply Chain', pillars.supplyChain)}>
          <span className="certified-pillar-dot" style={{ background: pillarColor(pillars.supplyChain) }} />
          SC
        </span>
        <span className="certified-pillar" title={pillarTitle('Interface Security', pillars.interfaceSecurity)}>
          <span className="certified-pillar-dot" style={{ background: pillarColor(pillars.interfaceSecurity) }} />
          IS
        </span>
        <span className="certified-pillar" title={pillarTitle('Runtime Behavior', pillars.runtimeBehavior)}>
          <span className="certified-pillar-dot" style={{ background: pillarColor(pillars.runtimeBehavior) }} />
          RB
        </span>
        <span className="certified-pillar" title={pillarTitle('Operational Trust', pillars.operationalTrust)}>
          <span className="certified-pillar-dot" style={{ background: pillarColor(pillars.operationalTrust) }} />
          OT
        </span>
      </div>

      <div className="certified-card-breakdown">
        {data.categories
          .slice()
          .sort((a, b) => a.score - b.score)
          .slice(0, 3)
          .map((cat) => (
            <span key={cat.name} className="certified-dim-bar" title={`${cat.name}: ${cat.score}/100`}>
              <span className="certified-dim-label">{cat.name.replace(/([A-Z])/g, ' $1').trim()}</span>
              <span className="certified-dim-track">
                <span
                  className="certified-dim-fill"
                  style={{
                    width: `${cat.score}%`,
                    background: pillarColor(cat.score),
                  }}
                />
              </span>
              <span className="certified-dim-score">{cat.score}</span>
            </span>
          ))}
      </div>

      <div className="certified-package-footer">
        <span
          className="socket-score-pill"
          style={{ background: trustGradeColor(grade) }}
        >
          {pkg.score}/100 · {grade}
        </span>
        <span className="certified-card-meta">
          <span className={`certified-scan-tier certified-scan-${pkg.scanTier}`}>
            {pkg.scanTier}
          </span>
          <span className={`certified-freshness ${freshnessClass(freshness)}`}>
            {freshnessLabel(freshness)}
          </span>
        </span>
      </div>

      <div className="certified-card-confidence">
        <span
          className={`certified-confidence-badge certified-confidence-${sources.answered === sources.total ? 'verified' : 'estimated'}`}
          title={sources.missing.length ? `No data from: ${sources.missing.join(', ')}` : 'Every data source answered'}
        >
          Data from {sources.answered} of {sources.total} sources
        </span>
      </div>
    </Link>
  );
}

const PAGE_SIZE = 50;

function pageNumbers(current: number, totalPages: number): number[] {
  const pages = new Set<number>();
  pages.add(1);
  pages.add(totalPages);
  for (let i = Math.max(2, current - 2); i <= Math.min(totalPages - 1, current + 2); i++) {
    pages.add(i);
  }
  return [...pages].sort((a, b) => a - b);
}

export function PackageGrid() {
  const [packages, setPackages] = useState<ListedPackage[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [ecosystem, setEcosystem] = useState<'' | 'npm' | 'pypi' | 'docker'>('');
  const [noCves, setNoCves] = useState(false);
  const [provenance, setProvenance] = useState(false);
  const [liveOnly, setLiveOnly] = useState(false);
  const [sort, setSort] = useState<'recent' | 'score' | 'downloads'>('recent');
  const [compare, setCompare] = useState<string[]>([]);
  const filterKey = `${ecosystem}|${noCves}|${provenance}|${liveOnly}|${sort}`;
  const toggleCompare = (id: string) =>
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 3 ? c : [...c, id]));

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchPackages = useCallback(async (p: number, q: string, f: string) => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ offset: String((p - 1) * PAGE_SIZE), limit: String(PAGE_SIZE) });
      if (q) params.set('q', q);
      const [eco, nc, pv, lv, so] = f.split('|');
      if (eco) params.set('ecosystem', eco);
      if (nc === 'true') params.set('nocves', '1');
      if (pv === 'true') params.set('provenance', '1');
      if (lv === 'true') params.set('live', '1');
      if (so && so !== 'recent') params.set('sort', so);
      const res = await fetch(`/api/v1/scores/recent?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPackages(data.packages ?? []);
      setTotal(data.total ?? 0);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filterKey]);

  useEffect(() => {
    fetchPackages(page, debouncedSearch, filterKey);
  }, [page, debouncedSearch, filterKey, fetchPackages]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <>
      <div className="certified-recent-header">
        <h2>Scored packages</h2>
        {total > 0 && (
          <span className="certified-recent-count">{total} packages</span>
        )}
      </div>

      <div className="certified-search-bar" style={{ marginBottom: '1rem' }}>
        <input
          type="text"
          placeholder="Search packages..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="certified-search-input"
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            border: '1px solid var(--line-strong)',
            background: 'var(--surface)',
            color: 'var(--ink-strong)',
            fontSize: '0.95rem',
            outline: 'none',
          }}
        />
      </div>

      <div className="certified-filters" role="group" aria-label="Filter and sort">
        <div className="certified-seg" role="tablist" aria-label="Registry">
          {([['', 'All'], ['npm', 'npm'], ['pypi', 'PyPI'], ['docker', 'Docker']] as const).map(([v, label]) => (
            <button key={v || 'all'} type="button" role="tab" aria-selected={ecosystem === v} className={ecosystem === v ? 'is-on' : ''} onClick={() => setEcosystem(v)}>
              {label}
            </button>
          ))}
        </div>
        <label className="certified-check"><input type="checkbox" checked={noCves} onChange={(e) => setNoCves(e.target.checked)} /> No known CVEs</label>
        <label className="certified-check"><input type="checkbox" checked={provenance} onChange={(e) => setProvenance(e.target.checked)} /> Provenance verified</label>
        <label className="certified-check"><input type="checkbox" checked={liveOnly} onChange={(e) => setLiveOnly(e.target.checked)} /> Live-probed</label>
        <label className="certified-sort">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="recent">Recently scored</option>
            <option value="score">Highest score</option>
            <option value="downloads">Most downloaded</option>
          </select>
        </label>
      </div>

      {compare.length ? (
        <div className="certified-compare-bar" role="status">
          <span>{compare.length} selected: {compare.join(', ')}</span>
          <a className="socket-search-btn" href={`/certified/compare?${compare.map((c) => `p=${encodeURIComponent(c)}`).join('&')}`} aria-disabled={compare.length < 2}>
            Compare {compare.length < 2 ? '(pick 2–3)' : ''}
          </a>
          <button type="button" className="link-icon" onClick={() => setCompare([])}>Clear</button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="certified-error card-elevated" style={{ padding: '1.25rem' }}>
          {error}
        </p>
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--ink-3)' }}>
          Loading packages...
        </div>
      ) : packages.length === 0 ? (
        <p className="certified-hero-lead" style={{ textAlign: 'left' }}>
          No cached scores yet. Look up a package above — scores are computed on demand from npm
          and CVE feeds.
        </p>
      ) : (
        <>
          <div className="certified-package-grid">
            {packages.map((pkg) => (
              <div key={pkg.id} className="certified-card-wrap">
                {'outdated' in pkg ? <PendingCard pkg={pkg} /> : <PackageCard pkg={pkg} />}
                {'outdated' in pkg ? null : (
                  <label className="certified-compare-toggle">
                    <input
                      type="checkbox"
                      checked={compare.includes(pkg.packageName)}
                      disabled={!compare.includes(pkg.packageName) && compare.length >= 3}
                      onChange={() => toggleCompare(pkg.packageName)}
                    />
                    Compare
                  </label>
                )}
              </div>
            ))}
          </div>
          {totalPages > 1 && (
            <nav className="certified-pagination" aria-label="Pagination">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="certified-page-btn"
              >
                ‹ Prev
              </button>
              {pageNumbers(page, totalPages).map((n, i, arr) => (
                <span key={n} className="certified-page-group">
                  {i > 0 && arr[i - 1] !== n - 1 ? <span className="certified-page-ellipsis">…</span> : null}
                  <button
                    onClick={() => setPage(n)}
                    className={`certified-page-btn ${n === page ? 'certified-page-active' : ''}`}
                    aria-current={n === page ? 'page' : undefined}
                  >
                    {n}
                  </button>
                </span>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="certified-page-btn"
              >
                Next ›
              </button>
            </nav>
          )}
        </>
      )}
    </>
  );
}