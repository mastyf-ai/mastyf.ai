// GENERATED from src/growth/compliance/pack.ts by scripts/sync-compliance.mjs. Edit the source, then re-run.
/**
 * `mastyf-ai compliance`: the evidence pack. One self-contained HTML page (print to PDF) mapping the
 * provisions of the EU AI Act, India's DPDP Act and Rules, RBI FREE-AI, the CERT-In Directions and SOC 2 to
 * what this deployment records, with a SHA-256 of the evidence so a copy can be checked later.
 */
import { createHash } from 'node:crypto';
import type { BrandMarks, ComplianceEvidence } from './types';
import type { FrameworkResult, Status } from './frameworks';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const STATUS_LABEL: Record<Status, string> = {
  evidenced: 'Evidenced',
  partial: 'Partly evidenced',
  gap: 'Gap',
  organisational: 'Your process',
};

export function evidenceDigest(e: ComplianceEvidence): string {
  return createHash('sha256').update(JSON.stringify(e)).digest('hex');
}

const plusHours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

export function renderCompliancePack(input: {
  evidence: ComplianceEvidence;
  results: FrameworkResult[];
  hostname: string;
  version: string;
  site: string;
  logo?: BrandMarks | null;
}): string {
  const { evidence: e, results } = input;
  const site = input.site.replace(/\/+$/, '');
  const digest = evidenceDigest(e);
  const signed = (e.receipts.signed.present && e.receipts.signed.valid) || (e.receipts.shield.present && e.receipts.shield.valid);
  const tampered = (e.receipts.signed.present && !e.receipts.signed.valid) || (e.receipts.shield.present && !e.receipts.shield.valid);
  const scopeLine = e.scope.kind === 'machine' ? `machine ${e.scope.label}` : `workspace ${e.scope.label}, ${e.scope.machines} machine${e.scope.machines === 1 ? '' : 's'}`;
  const receiptLine = [
    e.receipts.signed.present ? `${e.receipts.signed.receipts.toLocaleString('en-US')} signed receipts from ${e.receipts.signed.source}: ${e.receipts.signed.valid ? 'verified' : `FAILED (${e.receipts.signed.error ?? 'not verified'})`}` : null,
    e.receipts.shield.present ? `Shield ledger, ${e.receipts.shield.entries.toLocaleString('en-US')} receipts: ${e.receipts.shield.valid ? 'chain verified' : `FAILED (${e.receipts.shield.error ?? 'not verified'})`}` : null,
  ].filter(Boolean).join('; ') || 'none yet';
  const clockLine = e.clock
    ? e.clock.checked ? `${Math.abs(e.clock.offsetMs ?? 0)} ms from ${e.clock.answered.join(', ')}` : 'NIC/NPL time servers not reachable from here'
    : 'measured per machine (run mastyf-ai compliance on each)';

  const summary = results
    .map(
      (r) =>
        `<tr><td><a href="#${r.framework.id}">${esc(r.framework.name)}</a></td><td class="num">${r.counts.evidenced}</td><td class="num">${r.counts.partial}</td><td class="num">${r.counts.gap}</td><td class="num">${r.counts.organisational}</td></tr>`,
    )
    .join('');

  const sections = results
    .map(
      (r) => `<section id="${r.framework.id}">
  <h2>${esc(r.framework.name)}</h2>
  <p class="dim">${esc(r.framework.instrument)}. ${esc(r.framework.scope)}</p>
  <table><thead><tr><th>Provision</th><th>Status</th><th>What this deployment shows</th></tr></thead><tbody>
  ${r.results
    .map(
      ({ provision: p, assessment: a }) =>
        `<tr><td><b>${esc(p.citation)}</b> ${esc(p.title)}<span class="sub">${esc(p.obligation)}</span></td><td><span class="st st-${a.status}">${STATUS_LABEL[a.status]}</span></td><td>${esc(a.finding)}${a.action ? `<span class="sub act">→ ${esc(a.action)}</span>` : ''}</td></tr>`,
    )
    .join('')}
  </tbody></table>
</section>`,
    )
    .join('\n');

  const showClocks = results.some((r) => r.framework.id === 'cert-in' || r.framework.id === 'dpdp');
  const triage = e.recentBlocks.length
    ? `<table><thead><tr><th>Noticed (blocked)</th><th>Call</th><th>Rule</th>${showClocks ? '<th>CERT-In 6 h</th><th>DPDP 72 h</th>' : ''}</tr></thead><tbody>${e.recentBlocks
        .map(
          (b) =>
            `<tr><td>${esc(b.at.replace('T', ' ').slice(0, 16))} UTC</td><td><code>${esc(b.tool)}</code> on ${esc(b.server)}</td><td>${b.rule ? `<code>${esc(b.rule)}</code>` : '—'}</td>${showClocks ? `<td>${plusHours(b.at, 6)}</td><td>${plusHours(b.at, 72)}</td>` : ''}</tr>`,
        )
        .join('')}</tbody></table><p class="dim">A blocked attempt is not necessarily a reportable incident. These are the records to triage; the deadlines show when a report would be due if one is.</p>`
    : '<p class="dim">No blocked actions in the last 30 days.</p>';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mastyf compliance evidence</title>
<style>
:root{--bg:#fff;--fg:#141414;--dim:#6b6b6b;--line:#e4e4e4;--card:#f7f7f5;--accent:#a8741a;--ok:#15803d;--part:#b45309;--gap:#b91c1c;--org:#4b5563}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--fg:#ececec;--dim:#9a9a9a;--line:#2a2a2a;--card:#1b1b1b;--accent:#d9a441;--ok:#4ade80;--part:#f59e0b;--gap:#f87171;--org:#9ca3af}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 16px 64px}h1{margin:0 0 .25rem;font-size:1.6rem}h2{font-size:1.15rem;margin:0 0 .25rem}
header p{margin:.25rem 0;color:var(--dim)}.brand{display:flex;align-items:center;gap:14px}.brand img{display:block;flex:none}
section{border:1px solid var(--line);border-radius:12px;padding:18px;margin:18px 0;background:var(--card)}
table{width:100%;border-collapse:collapse;margin:10px 0;font-size:.9rem}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--dim);font-weight:600}.num{text-align:right}.sub{display:block;color:var(--dim);font-size:.82rem;margin-top:2px}.act{color:var(--fg)}
.st{font-size:.75rem;font-weight:700;white-space:nowrap}.st-evidenced{color:var(--ok)}.st-partial{color:var(--part)}.st-gap{color:var(--gap)}.st-organisational{color:var(--org)}
.dim{color:var(--dim)}code{font-size:.85em}a{color:var(--accent)}.note{border-left:3px solid var(--accent);padding:4px 12px;color:var(--dim)}
footer{color:var(--dim);font-size:.8rem;margin-top:24px;word-break:break-all}
@media print{body{background:#fff;color:#000}section{break-inside:avoid;background:#fff}picture source{display:none}a{color:#000}}
</style>
</head>
<body>
<main>
<header class="brand">
  ${input.logo ? `<picture><source srcset="${input.logo.light}" media="(prefers-color-scheme: dark)"><img src="${input.logo.dark}" width="44" height="48" alt="Mastyf"></picture>` : ''}
  <div>
  <h1>Compliance evidence for AI agents</h1>
  <p>${esc(e.generatedAt.replace('T', ' ').slice(0, 16))} UTC · ${esc(scopeLine)} · Mastyf AI ${esc(input.version)}</p>
  </div>
</header>
<p class="note">An evidence map for your auditor or counsel, not legal advice. Whether each provision applies depends on your organisation and use case. "Your process" marks duties no tool can evidence.</p>
<section>
  <h2>Summary</h2>
  <table><thead><tr><th>Framework</th><th class="num">Evidenced</th><th class="num">Partly</th><th class="num">Gaps</th><th class="num">Your process</th></tr></thead><tbody>${summary}</tbody></table>
  <p class="dim">Decision log: ${e.log.total.toLocaleString('en-US')} calls${e.log.oldest ? ` since ${esc(e.log.oldest.slice(0, 10))}` : ''}, kept ${e.retentionDays} days, on ${esc(e.location.storedAt)} (${esc(e.location.basis)}). Receipts: ${esc(receiptLine)}. Clock: ${esc(clockLine)}. MCP servers: ${e.inventory.servers}${e.scope.kind === 'machine' ? ` (${e.inventory.protected} behind Mastyf)` : ''}.</p>
  ${tampered ? '<p class="note" style="border-color:var(--gap);color:var(--gap)"><b>Receipt verification failed.</b> Some records may have been altered or removed; see the provisions marked as gaps.</p>' : ''}
</section>
${sections}
<section>
  <h2>Blocked actions to triage (last 30 days)</h2>
  ${triage}
</section>
${
  signed || tampered
    ? ''
    : e.scope.kind === 'machine'
      ? `<section class="dim"><h2>Make the record tamper-evident</h2><p>Update the Mastyf CLI or Shield and every decision gets a signed, hash-chained receipt this pack verifies. For one pack covering every machine, use Compliance in the mastyf.ai dashboard (Team and Enterprise). <a href="${esc(site)}/pricing">See the plans →</a></p></section>`
      : `<section class="dim"><h2>Make the record tamper-evident</h2><p>Turn on Foresight-L (a signed receipt for every decision) or run Shield on your machines (a hash-chained ledger), and this pack verifies them.</p></section>`
}
<footer>Evidence SHA-256: ${digest}<br>${e.scope.kind === 'machine' ? 'Generated on this machine by <code>mastyf-ai compliance</code>; not uploaded anywhere. <code>mastyf-ai compliance --json</code> writes the exact evidence this digest covers.' : 'Generated by mastyf.ai for this workspace. The JSON download holds the exact evidence this digest covers.'}</footer>
</main>
</body>
</html>
`;
}
