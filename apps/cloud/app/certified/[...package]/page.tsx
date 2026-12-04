import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { verifyPublicCertification } from '@/lib/industry-standard';
import {
  InvalidPackageNameError,
  isDeepScanEnabled,
  PackageNotFoundError,
  resolvePackageScoreWithStale,
} from '@/lib/package-score-resolver';
import { BadgeEmbedGallery } from '@/components/BadgeEmbedGallery';
import { DeepScanButton } from '@/components/DeepScanButton';
import { PackageNotFound } from '@/components/PackageNotFound';
import { ScanTierBadge } from '@/components/ScanTierBadge';
import { ScoreReportPanel } from '@/components/ScoreReportPanel';
import { ScoreRing } from '@/components/ScoreRing';
import { computeTrustGrade } from '@/lib/trust-badge-grade';
import { mergePackageData, formatDownloads, formatDays, checksFromMerged } from '@/lib/package-data-merge';
import {
  packagePathFromSegments,
  renderTrustBadgeSvg,
  resolveCloudBaseUrl,
} from '@/lib/trust-badge-svg';
import { getHistory, latestReleaseEvent, listDisputes } from '@/lib/certified-store';
import { ECOSYSTEM_LABEL, installCommand, parsePackageId, registryUrl } from '@/lib/package-ref';
import { shieldPolicyFromManifest } from '@/lib/policy-from-manifest';
import { safeAuth } from '@/lib/safe-auth';
import { LiveProbePanel, type LiveCheck } from '@/components/certified/LiveProbePanel';
import { ReleaseHistory } from '@/components/certified/ReleaseHistory';
import { SourcesList } from '@/components/certified/SourcesList';
import { ShieldPolicyCard } from '@/components/certified/ShieldPolicyCard';
import { SubscribeForm } from '@/components/certified/SubscribeForm';
import { DisputeForm } from '@/components/certified/DisputeForm';
import { DisputesList } from '@/components/certified/DisputesList';
import '../certified.css';
import '../socket-certified.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ package: string[] }> };

async function resolveCloudBaseFromHeaders(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host');
  const proto = h.get('x-forwarded-proto') || 'http';
  if (host) return `${proto}://${host}`;
  return resolveCloudBaseUrl();
}

export default async function CertifiedPackagePage({ params }: Props) {
  const segments = (await params).package ?? [];
  const packageName = packagePathFromSegments(segments);
  if (!packageName) notFound();

  const cloudBase = await resolveCloudBaseFromHeaders();

  let score: Awaited<ReturnType<typeof resolvePackageScoreWithStale>>['score'];
  let isStale = false;
  try {
    const result = await resolvePackageScoreWithStale(packageName);
    score = result.score;
    isStale = result.stale;
  } catch (err: unknown) {
    if (err instanceof PackageNotFoundError || err instanceof InvalidPackageNameError) {
      return <PackageNotFound packageName={packageName} />;
    }
    throw err;
  }

  const ref = parsePackageId(score.packageName) ?? parsePackageId(packageName);
  const checks = (score.checks ?? []) as Array<Record<string, unknown>>;
  const findCheck = (id: string) => checks.find((c) => c.id === id);
  const live = (findCheck('live-probe') ?? null) as LiveCheck | null;
  const sources = ((findCheck('sources')?.items as Array<{ name: string; url: string; fetchedAt: string; status: string; detail?: string }>) ?? []);
  const cveList = ((findCheck('cve-findings')?.findings as Array<{ id: string; severity: string; cvss?: number | null; fixedVersion?: string | null }>) ?? []);
  const container = findCheck('container') as { runsAsRoot?: boolean; user?: string; sizeBytes?: number } | undefined;
  const scanFindings = ((findCheck('behavioral-probe')?.findings as Array<{ key?: string; title: string; file?: string; line?: number }>) ?? [])
    .filter((f) => f.key)
    .map((f) => ({ key: f.key!, title: `${f.title} (${f.file ?? ''}${f.line ? `:${f.line}` : ''})` }));
  const [history, disputes, session] = await Promise.all([
    getHistory(score.packageName),
    listDisputes(score.packageName),
    safeAuth(),
  ]);
  const change = await latestReleaseEvent(score.packageName, score.version);
  const policyYaml = ref ? shieldPolicyFromManifest(ref, score.version, score.score, live) : null;
  const shownVersion = score.version.startsWith('sha256:') ? score.version.slice(0, 19) : `v${score.version}`;

  const grade = computeTrustGrade(score.score);
  const data = mergePackageData(
    score.scoreReport,
    score.checks,
    score.score,
    grade,
    score.level,
    score.version,
  );

  let verification: Awaited<ReturnType<typeof verifyPublicCertification>> | null = null;
  if (score.source === 'attested') {
    try {
      verification = await verifyPublicCertification(score.id);
    } catch {
      verification = null;
    }
  }

  const badgeSvg = renderTrustBadgeSvg({
    score: score.score,
    grade,
    packageName,
    style: 'flat',
  });

  return (
    <main className="score-page">
      {isStale && (
        <div style={{
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-line)',
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          color: 'var(--accent)',
          fontSize: '0.9rem',
        }}>
          This score data may be outdated.
        </div>
      )}

      <nav className="score-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden>/</span>
        <Link href="/certified">Security scores</Link>
        <span aria-hidden>/</span>
        <span className="score-breadcrumb-current">{packageName}</span>
      </nav>

      <section className="score-hero card-elevated">
        <div className="score-hero-grid">
          <div className="score-hero-ring">
            <ScoreRing score={score.score} grade={grade} size={168} />
          </div>

          <div className="score-hero-body">
            <p className="score-hero-eyebrow">Package trust score</p>
            <h1 className="score-hero-title">{packageName}</h1>

            <div className="score-meta-chips">
              {ref ? <span className="score-chip">{ECOSYSTEM_LABEL[ref.ecosystem]}</span> : null}
              <span className="score-chip" title={score.version}>{shownVersion}</span>
              <span className="score-chip score-chip-cap">{score.level}</span>
              <ScanTierBadge tier={score.scanTier} source={score.source} />
            </div>

            <div
              className="score-hero-badge"
              dangerouslySetInnerHTML={{ __html: badgeSvg }}
            />

            <p className="score-hero-summary">{data.summary}</p>
            {ref ? (
              <p className="certified-meta">
                Scored release: <code>{installCommand(ref, score.version)}</code> ·{' '}
                <a href={registryUrl(ref, score.version)} rel="noopener noreferrer" target="_blank">{ECOSYSTEM_LABEL[ref.ecosystem]} page</a>
              </p>
            ) : null}

            {verification ? (
              <p className={`score-attestation score-attestation-${verification.valid ? 'valid' : 'invalid'}`}>
                Attestation {verification.valid ? 'valid' : verification.expired ? 'expired' : 'invalid'}
              </p>
            ) : null}

            <DeepScanButton
              packageName={packageName}
              enabled={isDeepScanEnabled()}
              currentTier={score.scanTier}
              source={score.source}
            />
          </div>
        </div>

        <div className="score-stat-row">
          <div className="score-stat-card">
            <span className="score-stat-label">Scored</span>
            <strong>{new Date(score.computedAt).toLocaleString()}</strong>
          </div>
          <div className="score-stat-card">
            <span className="score-stat-label">Live sandbox probe</span>
            <strong>
              {!live ? 'Queued' : live.status === 'ok' ? `${live.behaviour?.findings?.length ?? 0} problem(s)` : live.status === 'needs-config' ? 'Needs configuration' : 'Could not run'}
            </strong>
          </div>
          <div className="score-stat-card">
            <span className="score-stat-label">Releases scored</span>
            <strong>{Math.max(1, history.length)}</strong>
          </div>
          <div className="score-stat-card">
            <span className="score-stat-label">Trust level</span>
            <strong className="score-stat-cap">{score.level}</strong>
          </div>
        </div>
      </section>

      <section className="score-report-card card-elevated signal-summary">
        <h2 className="score-section-title">Package signals</h2>
        <div className="score-stat-grid">
          {data.license ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">License</span>
              <strong>{data.license}</strong>
            </div>
          ) : null}
          {data.downloads !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Downloads / week</span>
              <strong>{formatDownloads(data.downloads)}</strong>
            </div>
          ) : null}
          {data.maintainers !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Maintainers</span>
              <strong>{data.maintainers}</strong>
            </div>
          ) : null}
          {data.packageAgeDays !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Package age</span>
              <strong>{formatDays(data.packageAgeDays)}</strong>
            </div>
          ) : null}
          {data.lastPublishedDays !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Last published</span>
              <strong>{formatDays(data.lastPublishedDays)} ago</strong>
            </div>
          ) : null}
          {data.depCount !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Direct deps</span>
              <strong>{data.depCount}</strong>
            </div>
          ) : null}
          <div className="score-stat-tile">
            <span className="score-stat-label">CVEs known</span>
            <strong className={data.cves.total > 0 ? 'signal-cve-bad' : 'signal-cve-clean'}>
              {data.cves.total}
              {data.cves.maxCvss > 0 ? ` (highest CVSS ${data.cves.maxCvss.toFixed(1)})` : ''}
            </strong>
          </div>
          {container ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Runs as</span>
              <strong className={container.runsAsRoot ? 'signal-cve-bad' : 'signal-cve-clean'}>{container.runsAsRoot ? 'root' : container.user}</strong>
            </div>
          ) : null}
          {data.hasRepo !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">Source repo</span>
              <strong>{data.hasRepo ? 'Yes' : 'No'}</strong>
            </div>
          ) : null}
          {data.cveFree !== undefined ? (
            <div className="score-stat-tile">
              <span className="score-stat-label">CVE-free check</span>
              <strong className={data.cveFree ? 'signal-cve-clean' : 'signal-cve-bad'}>
                {data.cveFree ? 'Passed' : 'Failed'}
              </strong>
            </div>
          ) : null}
        </div>
        {data.description ? (
          <p className="score-section-lead" style={{ marginTop: '0.75rem' }}>
            {data.description}
          </p>
        ) : null}
      </section>

      <ScoreReportPanel
        report={{
          overallScore: data.score,
          grade: data.grade,
          summaryPlainEnglish: data.summary,
          categories: data.categories,
          improvementActions: data.improvementActions,
          issues: data.issues,
        }}
        probe={data.probe ?? undefined}
        version={score.version}
        packageId={score.packageName}
      />

      <LiveProbePanel live={live} />

      <section className="score-report-card card-elevated" id="disputes">
        <h2 className="score-section-title">Disputes</h2>
        <p className="score-section-lead">
          Pattern matching can be wrong. Anyone signed in can dispute a code-scan finding; disputes are public, and a
          finding leaves the score only when a reviewer upholds the dispute.
        </p>
        <DisputesList disputes={disputes} />
        <DisputeForm
          packageId={score.packageName}
          version={score.version}
          findings={scanFindings}
          signedIn={Boolean(session?.user?.id)}
          loginHref={`/login?callbackUrl=${encodeURIComponent(`/certified/${encodeURIComponent(score.packageName)}#disputes`)}`}
        />
        {!scanFindings.length && !disputes.length ? <p className="certified-meta">The code scan found nothing to dispute.</p> : null}
      </section>

      <ReleaseHistory history={history} change={change} />

      <SourcesList sources={sources} cves={cveList} scoredAt={score.computedAt} />

      <div className="score-page-grid">
        {policyYaml ? <ShieldPolicyCard yaml={policyYaml} packageId={score.packageName} /> : null}
        <SubscribeForm packageId={score.packageName} />
        <section className="score-side-card card-elevated">
          <h2 className="score-section-title">Embed badge</h2>
          <p className="score-section-lead">
            Pick a layout and copy markdown, HTML, RST, BBCode, or AsciiDoc for your README.
          </p>
          <BadgeEmbedGallery
            cloudBaseUrl={cloudBase}
            packageName={packageName}
            badgeCacheKey={score.computedAt}
          />
        </section>

        {score.source === 'attested' ? (
          <section className="score-side-card card-elevated">
            <h2 className="score-section-title">Maintainer attestation</h2>
            <p className="score-section-lead">
              This score was published with a signed attestation from a maintainer proxy scan.
            </p>
            <pre className="score-code-block">{`mastyf-ai certify publish \\
  --server ${score.serverName} \\
  --package ${packageName} \\
  --pkg-version ${score.version} \\
  --cloud-url ${cloudBase}`}</pre>
          </section>
        ) : (
          <section className="score-side-card card-elevated">
            <h2 className="score-section-title">Improve this score</h2>
            <p className="score-section-lead">
              Fix the issues above. The next release is scored automatically overnight; you can also re-scan now.
            </p>
            <ul className="score-check-list">
              {checksFromMerged(data).map((c) => (
                <li key={`${c.id}-${c.name}`} className={c.passed ? 'pass' : 'fail'}>
                  <span className="score-check-icon" aria-hidden>{c.passed ? '✓' : '✗'}</span>
                  <div>
                    <strong>{c.name}</strong>
                    <p>{c.details}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}