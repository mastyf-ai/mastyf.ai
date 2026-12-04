/** Where every number on the page came from, with links and fetch times. */
type Source = { name: string; url: string; fetchedAt: string; status: string; detail?: string };
type Cve = { id: string; severity: string; cvss?: number | null; fixedVersion?: string | null; source?: string; summary?: string };

export function vulnUrl(id: string): string {
  if (/^GHSA-/i.test(id)) return `https://github.com/advisories/${id}`;
  if (/^CVE-/i.test(id)) return `https://nvd.nist.gov/vuln/detail/${id}`;
  return `https://osv.dev/vulnerability/${id}`;
}

const STATUS_LABEL: Record<string, string> = {
  ok: 'answered',
  degraded: 'partial answer',
  unavailable: 'no answer',
  'not-applicable': 'does not apply',
};

export function SourcesList({ sources, cves, scoredAt }: { sources: Source[]; cves: Cve[]; scoredAt: string }) {
  return (
    <section className="score-report-card card-elevated" id="sources">
      <h2 className="score-section-title">Where these numbers come from</h2>
      <p className="score-section-lead">Scored {new Date(scoredAt).toUTCString().replace(' GMT', ' UTC')}. Every source is public; follow a link to check it yourself.</p>
      {cves.length ? (
        <>
          <h3 className="score-report-subtitle">Vulnerabilities affecting this release</h3>
          <ul className="sources-list">
            {cves.map((c) => (
              <li key={c.id}>
                <a href={vulnUrl(c.id)} rel="noopener noreferrer" target="_blank">{c.id}</a>
                <span>
                  {c.severity}
                  {typeof c.cvss === 'number' ? ` · CVSS ${c.cvss.toFixed(1)}` : ''}
                  {c.fixedVersion ? ` · fixed in ${c.fixedVersion}` : ' · no fix yet'}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h3 className="score-report-subtitle">Sources</h3>
      <ul className="sources-list">
        {sources.map((s) => (
          <li key={s.name}>
            {s.url ? <a href={s.url} rel="noopener noreferrer" target="_blank">{s.name}</a> : <strong>{s.name}</strong>}
            <span>
              {STATUS_LABEL[s.status] ?? s.status}
              {s.detail ? ` · ${s.detail}` : ''}
              {' · '}
              <time dateTime={s.fetchedAt}>{new Date(s.fetchedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC</time>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
