/**
 * Side-by-side comparison of two or three MCP servers, release against release.
 * /certified/compare?p=<id>&p=<id>[&p=<id>]
 */
import Link from 'next/link';
import { resolvePackageScoreWithStale } from '@/lib/package-score-resolver';
import { ECOSYSTEM_LABEL, parsePackageId } from '@/lib/package-ref';
import { computeTrustGrade, trustGradeColor } from '@/lib/trust-badge-grade';
import { formatDays, formatDownloads } from '@/lib/package-data-merge';
import '../certified.css';
import '../socket-certified.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compare MCP servers · Mastyf Trust' };

type Check = Record<string, unknown> & { id?: string };
type Row = { label: string; values: Array<string | number | null>; better?: 'high' | 'low' };

function check(checks: unknown, id: string): Check | undefined {
  return Array.isArray(checks) ? (checks as Check[]).find((c) => c?.id === id) : undefined;
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  const raw = (await searchParams).p;
  const ids = [...new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).map((s) => parsePackageId(s)?.id).filter(Boolean) as string[])].slice(0, 3);
  const results = await Promise.all(ids.map((id) => resolvePackageScoreWithStale(id).then((r) => r.score).catch(() => null)));
  const scores = results.filter((r): r is NonNullable<typeof r> => r !== null);

  if (scores.length < 2) {
    return (
      <main className="score-page">
        <h1 className="score-hero-title">Compare MCP servers</h1>
        <p className="score-section-lead">Pick two or three servers on the <Link href="/certified">Certified list</Link> and choose Compare.</p>
      </main>
    );
  }

  const cats = [...new Set(scores.flatMap((s) => (s.scoreReport.categories ?? []).map((c) => c.name)))];
  const v = (fn: (s: (typeof scores)[number]) => string | number | null) => scores.map(fn);
  const rows: Row[] = [
    { label: 'Registry', values: v((s) => { const r = parsePackageId(s.packageName); return r ? ECOSYSTEM_LABEL[r.ecosystem] : null; }) },
    { label: 'Scored release', values: v((s) => (s.version.startsWith('sha256:') ? s.version.slice(7, 19) : s.version)) },
    { label: 'Known CVEs', values: v((s) => { const c = check(s.checks, 'cve-scan'); return c?.status === 'not-applicable' ? null : Number(c?.total ?? 0); }), better: 'low' },
    { label: 'Highest CVSS', values: v((s) => { const m = Number(check(s.checks, 'cve-scan')?.maxCvss ?? 0); return m > 0 ? m.toFixed(1) : null; }) },
    { label: 'Build provenance', values: v((s) => (check(s.checks, 'provenance')?.verified ? 'Verified' : 'None')) },
    {
      label: 'Code scan (scored findings)',
      values: v((s) => {
        const p = check(s.checks, 'behavioral-probe');
        if (p?.status !== 'ok') return null;
        return ((p.findings as Array<{ triage?: { status?: string } }>) ?? []).filter((f) => (f.triage?.status ?? 'confirmed-pattern') === 'confirmed-pattern').length;
      }),
      better: 'low',
    },
    {
      label: 'Live sandbox probe',
      values: v((s) => {
        const l = check(s.checks, 'live-probe');
        if (!l) return 'Not run yet';
        if (l.status !== 'ok') return l.status === 'needs-config' ? 'Needs configuration' : 'Could not run';
        const n = ((l.behaviour as { findings?: unknown[] } | null)?.findings ?? []).length;
        return n ? `${n} problem(s)` : 'Nothing unsafe observed';
      }),
    },
    {
      label: 'Tools (high-risk)',
      values: v((s) => {
        const t = check(s.checks, 'live-probe')?.tools as Array<{ risk: string }> | undefined;
        return t ? `${t.length} (${t.filter((x) => x.risk === 'high').length})` : null;
      }),
    },
    { label: 'Downloads / week', values: v((s) => { const d = Number(check(s.checks, 'npm-metadata')?.downloads7d ?? 0); return d > 0 ? formatDownloads(d) : null; }) },
    { label: 'Last release', values: v((s) => { const d = check(s.checks, 'npm-metadata')?.lastPublishedDays; return typeof d === 'number' ? `${formatDays(d)} ago` : null; }) },
    { label: 'License', values: v((s) => { const l = String(check(s.checks, 'npm-metadata')?.license ?? ''); return l && l !== 'unknown' ? l : null; }) },
    ...cats.map((name) => ({
      label: name,
      values: v((s) => (s.scoreReport.categories ?? []).find((c) => c.name === name)?.score ?? null),
      better: 'high' as const,
    })),
  ];

  const best = (r: Row) => {
    if (!r.better) return -1;
    const nums = r.values.map((x) => (typeof x === 'number' ? x : null));
    const valid = nums.filter((x): x is number => x !== null);
    if (valid.length < 2 || new Set(valid).size === 1) return -1;
    const target = r.better === 'high' ? Math.max(...valid) : Math.min(...valid);
    return nums.indexOf(target);
  };

  return (
    <main className="score-page">
      <nav className="score-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><span aria-hidden>/</span><Link href="/certified">Security scores</Link><span aria-hidden>/</span>
        <span className="score-breadcrumb-current">Compare</span>
      </nav>
      <h1 className="score-hero-title">Compare MCP servers</h1>
      <p className="score-section-lead">Each column is the release people install today. A dash means that signal was not measured for that server; it is never filled in.</p>
      <div className="score-table-wrap compare-wrap">
        <table className="score-table compare-table">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Signal</span></th>
              {scores.map((s) => (
                <th key={s.packageName} scope="col">
                  <Link href={`/certified/${encodeURIComponent(s.packageName)}`}>{s.packageName}</Link>
                  <span className="socket-score-pill" style={{ background: trustGradeColor(computeTrustGrade(s.score)) }}>
                    {s.score}/100 · {computeTrustGrade(s.score)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const b = best(r);
              return (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  {r.values.map((x, i) => (
                    <td key={i} className={i === b ? 'compare-best' : undefined}>{x === null || x === '' ? '—' : x}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
