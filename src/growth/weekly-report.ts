/**
 * `mastyf-ai weekly-report`: one self-contained HTML page (print it to PDF from the browser) of what
 * the agents on this machine did this week, which MCP servers they rely on and what they could do.
 * Sections that need Mastyf's paid products are shown greyed out, each with one line on what it adds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LocalActivity } from './local-activity.js';
import type { InstalledServer } from './inventory.js';
import { concerns, CONCERN_TEXT, resultKey, type CertifiedResult } from './certified-check.js';
import { CAPABILITY_ORDER, CAPABILITY_TEXT, headline, type DamageMap } from './damage-map.js';
import type { ShadowStatus } from './shadow.js';
import type { FrameworkResult } from './compliance/frameworks.js';

import type { BrandMarks } from './compliance/types.js';
export type { BrandMarks };

export function loadBrandMarks(dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'brand')): BrandMarks | null {
  try {
    const uri = (f: string) => `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
    return { dark: uri('mastyf-mark-dark.png'), light: uri('mastyf-mark-light.png') };
  } catch {
    return null;
  }
}

export interface WeeklyReportInput {
  generatedAt: Date;
  version: string;
  hostname: string;
  activity: LocalActivity;
  servers: InstalledServer[];
  certified: Map<string, CertifiedResult> | null;
  certifiedError: string | null;
  damage: DamageMap;
  shadow: ShadowStatus | null;
  /** Why there is no shadow section: not linked, off, or an error. */
  shadowNote: string | null;
  site: string;
  /** Shown in the header; omitted when the assets are missing. */
  logo?: BrandMarks | null;
  /** Compliance readiness per framework (from `mastyf-ai compliance`). */
  compliance?: FrameworkResult[] | null;
  /** Shield's signed receipts are on this machine: the signed-trail section is not locked. */
  signedReceipts?: boolean;
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const n = (v: number) => v.toLocaleString('en-US');

function locked(title: string, body: string, cta: { label: string; href: string }): string {
  return `<section class="locked" aria-label="${esc(title)} (not included)">
  <h2>${esc(title)} <span class="lock">Not included</span></h2>
  <p>${body}</p>
  <p><a href="${esc(cta.href)}">${esc(cta.label)} →</a></p>
</section>`;
}

export function renderWeeklyReport(r: WeeklyReportInput): string {
  const a = r.activity;
  const site = r.site.replace(/\/+$/, '');
  const from = new Date(a.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const to = r.generatedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const stdio = r.servers.filter((s) => s.transport === 'stdio');
  const unprotected = stdio.filter((s) => !s.wrappedBy);
  const withPkg = r.servers.filter((s) => s.pkg);
  const unscored = withPkg.filter((s) => r.certified?.get(resultKey(s.pkg!))?.status !== 'scored');
  const flaggedServers = withPkg.filter((s) => concerns(r.certified?.get(resultKey(s.pkg!))).length > 0);
  const maxDay = Math.max(1, ...a.byDay.map((d) => d.calls));

  const activitySection = a.available
    ? `<section>
  <h2>What your agents did</h2>
  <div class="tiles">
    <div><b>${n(a.total)}</b><span>tool calls checked</span></div>
    <div><b>${n(a.blocked)}</b><span>blocked by your rules</span></div>
    <div><b>${n(a.flagged)}</b><span>flagged for review</span></div>
    <div><b>${n(a.servers.length)}</b><span>MCP servers used</span></div>
  </div>
  ${
    a.byDay.length
      ? `<div class="bars" role="img" aria-label="Calls per day">${a.byDay
          .map(
            (d) =>
              `<div class="bar" title="${esc(d.day)}: ${n(d.calls)} calls, ${n(d.blocked)} blocked"><i style="height:${Math.round((d.calls / maxDay) * 100)}%"></i><em>${esc(d.day.slice(5))}</em></div>`,
          )
          .join('')}</div>`
      : ''
  }
  ${
    a.tools.length
      ? `<table><thead><tr><th>Tool</th><th>Server</th><th class="num">Calls</th><th class="num">Blocked</th></tr></thead><tbody>${a.tools
          .slice(0, 12)
          .map((t) => `<tr><td><code>${esc(t.tool)}</code></td><td>${esc(t.server)}</td><td class="num">${n(Number(t.calls))}</td><td class="num">${n(Number(t.blocked))}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="dim">No tool calls went through the proxy this week.</p>'
  }
  ${
    a.blockRules.length
      ? `<p class="dim">Rules that blocked most: ${a.blockRules.map((b) => `<code>${esc(b.rule)}</code> (${n(Number(b.count))})`).join(', ')}</p>`
      : ''
  }
</section>`
    : `<section><h2>What your agents did</h2><p class="dim">No local history yet. Protect your agents with <code>mastyf-ai connect</code> and calls appear here.</p></section>`;

  const serverRows = r.servers
    .map((s) => {
      const c = s.pkg ? r.certified?.get(resultKey(s.pkg)) : undefined;
      const worries = concerns(c);
      const grade = c?.status === 'scored' ? `${esc(c.grade)} <span class="dim">(${n(c.score ?? 0)})</span>` : s.pkg ? '<span class="dim">being scored</span>' : '<span class="dim">local or remote</span>';
      return `<tr${worries.length ? ' class="warn"' : ''}><td>${esc(s.name)}<span class="sub">${esc(s.agentName)}</span></td><td>${s.pkg ? `<a href="${esc(site + (c?.url ?? `/certified/${encodeURIComponent(s.pkg.id)}`))}">${esc(s.pkg.id)}</a>` : '<span class="dim">—</span>'}</td><td>${grade}</td><td>${s.wrappedBy ? (s.wrappedBy === 'shield' ? 'Shield' : 'Mastyf CLI') : s.transport === 'http' ? '<span class="dim">remote</span>' : '<b>No</b>'}</td><td>${worries.map((w) => esc(CONCERN_TEXT[w])).join('; ') || '<span class="dim">—</span>'}</td></tr>`;
    })
    .join('');

  const serversSection = `<section>
  <h2>MCP servers your agents rely on</h2>
  <p>${n(r.servers.length)} configured; ${n(unprotected.length)} local server${unprotected.length === 1 ? '' : 's'} not behind Mastyf; ${n(flaggedServers.length)} with something to look at; ${n(unscored.length)} not scored yet.${r.certifiedError ? ` <span class="dim">(Certified could not be reached: ${esc(r.certifiedError)})</span>` : ''}</p>
  ${r.servers.length ? `<table><thead><tr><th>Server</th><th>Package</th><th>Certified</th><th>Protected</th><th>Look at</th></tr></thead><tbody>${serverRows}</tbody></table>` : ''}
</section>`;

  const reachLine = headline(r.damage);
  const damageSection = `<section>
  <h2>Worst case: what your agents can do</h2>
  ${
    reachLine
      ? `<p class="lead">${esc(reachLine)}</p><ul>${CAPABILITY_ORDER.filter((c) => r.damage.reach[c]?.length)
          .map((c) => `<li><b>${esc(CAPABILITY_TEXT[c])}</b>: ${r.damage.reach[c]!.map(esc).join(', ')}</li>`)
          .join('')}</ul>`
      : '<p class="dim">Nothing high-impact found in the tools seen so far.</p>'
  }
</section>`;

  const shadowSection = r.shadow?.enabled
    ? `<section>
  <h2>What Protocol X would have stopped</h2>
  <p class="lead">Protocol X judged ${n(r.shadow.judged)} call${r.shadow.judged === 1 ? '' : 's'} your rules allowed and would have stopped <b>${n(r.shadow.wouldBlockTotal)}</b>. It ran after the fact; nothing was blocked.</p>
  ${
    r.shadow.wouldBlock.length
      ? `<table><thead><tr><th>When</th><th>Call</th><th class="num">Confidence</th></tr></thead><tbody>${r.shadow.wouldBlock
          .slice(0, 10)
          .map((c) => `<tr><td>${esc(new Date(c.occurredAt).toLocaleString('en-GB'))}</td><td><code>${esc(c.tool)}</code> on ${esc(c.server)}</td><td class="num">${Math.round(c.confidence * 100)}%</td></tr>`)
          .join('')}</tbody></table><p><a href="${esc(r.shadow.detailsUrl)}">What each call sent →</a></p>`
      : ''
  }
  ${r.shadow.plan === 'free' ? `<p><a href="${esc(site)}/pricing">Block these before they run: Protocol X is included in Mastyf Shield →</a></p>` : ''}
</section>`
    : locked(
        'What Protocol X would have stopped',
        `Protocol X can judge the ${a.available ? n(a.allowed) + ' ' : ''}calls your rules allowed this week, after the fact, and show what it would have stopped. Free for 500 calls a month. ${esc(r.shadowNote ?? '')}`,
        { label: 'Turn it on: mastyf-ai shadow on', href: `${site}/protocol-x` },
      );

  const f = r.shadow?.enabled ? r.shadow.foresight : null;
  const foresightSection = f?.applies
    ? `<section>
  <h2>What Foresight-L would have stopped</h2>
  <p class="lead">Foresight-L judged ${n(f.judged)} allowed call${f.judged === 1 ? '' : 's'}, each with the calls before it in the same session, and would have blocked <b>${n(f.wouldBlockTotal)}</b> and held ${n(f.wouldReviewTotal)} for review. It ran after the fact on redacted summaries; nothing was blocked.</p>
  ${
    f.catches.length
      ? `<table><thead><tr><th>When</th><th>Call</th><th>Verdict</th><th>Why</th></tr></thead><tbody>${f.catches
          .slice(0, 10)
          .map(
            (c) =>
              `<tr${c.verdict === 'block' ? ' class="warn"' : ''}><td>${esc(new Date(c.occurredAt).toLocaleString('en-GB'))}</td><td><code>${esc(c.tool)}</code> on ${esc(c.server)}</td><td>${c.verdict === 'block' ? 'Block' : 'Hold'}${c.risk ? `<span class="sub">${esc(c.risk)} risk</span>` : ''}</td><td>${esc(c.reasons.slice(0, 2).join('; '))}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : ''
  }
  <p class="dim">Free allowance: ${n(f.used)} of ${n(f.cap)} verdicts this month.</p>
  ${f.wouldBlockTotal > 0 ? `<p><a href="${esc(site)}/pricing">Block these before they run: Foresight-L is in Developer Pro →</a></p>` : ''}
</section>`
    : r.shadow?.plan === 'paid'
      ? ''
      : locked(
          'Consequence prediction',
          `Foresight-L judges each action by its likely consequences, across the whole session.${a.available ? ` ${n(a.allowed)} allowed call${a.allowed === 1 ? ' was' : 's were'} not judged this week.` : ''} Free workspaces get 200 Foresight-L verdicts a month with shadow verdicts on.`,
          { label: 'Turn it on: mastyf-ai shadow on', href: `${site}/foresight` },
        );

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mastyf weekly report</title>
<style>
:root{--bg:#fff;--fg:#141414;--dim:#6b6b6b;--line:#e4e4e4;--card:#f7f7f5;--accent:#a8741a;--warn:#b45309;--bar:#c99a3c}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--fg:#ececec;--dim:#9a9a9a;--line:#2a2a2a;--card:#1b1b1b;--accent:#d9a441;--warn:#f59e0b;--bar:#b8862f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:920px;margin:0 auto;padding:32px 16px 64px}
header p{margin:.25rem 0;color:var(--dim)}.brand{display:flex;align-items:center;gap:14px}.brand img{display:block;flex:none}h1{margin:0 0 .25rem;font-size:1.6rem}h2{font-size:1.1rem;margin:0 0 .75rem}
section{border:1px solid var(--line);border-radius:12px;padding:18px 18px 8px;margin:18px 0;background:var(--card)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.tiles div{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--bg)}.tiles b{display:block;font-size:1.5rem}.tiles span{color:var(--dim);font-size:.85rem}
.bars{display:flex;gap:6px;align-items:flex-end;height:90px;margin:6px 0 14px}.bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%}
.bar i{display:block;background:var(--bar);border-radius:4px 4px 0 0;min-height:2px}.bar em{font-style:normal;font-size:.7rem;color:var(--dim);text-align:center}
table{width:100%;border-collapse:collapse;margin:6px 0 12px;font-size:.9rem}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--dim);font-weight:600}.num{text-align:right}tr.warn td:first-child{border-left:3px solid var(--warn)}
.sub{display:block;color:var(--dim);font-size:.8rem}.dim{color:var(--dim)}.lead{font-size:1.05rem}code{font-size:.85em}
a{color:var(--accent)}.locked{opacity:.75;border-style:dashed}.lock{font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;border:1px solid var(--line);border-radius:99px;padding:2px 8px;margin-left:6px;color:var(--dim);vertical-align:middle}
footer{color:var(--dim);font-size:.8rem;margin-top:24px}
@media print{body{background:#fff;color:#000}picture source{display:none}section{break-inside:avoid;background:#fff}a{color:#000}}
</style>
</head>
<body>
<main>
<header class="brand">
  ${
    r.logo
      ? `<picture><source srcset="${r.logo.light}" media="(prefers-color-scheme: dark)"><img src="${r.logo.dark}" width="44" height="48" alt="Mastyf"></picture>`
      : ''
  }
  <div>
  <h1>Mastyf weekly report</h1>
  <p>${esc(from)} – ${esc(to)} · ${esc(r.hostname)} · Mastyf AI ${esc(r.version)}</p>
  </div>
</header>
${activitySection}
${shadowSection}
${serversSection}
${damageSection}
${locked(
  'Damage ceilings',
  'Mastyf Authority makes the worst an agent can do a small, known number: computed in advance and enforced where the data and the irreversible actions live.',
  { label: 'Talk to us about an Authority pilot', href: `${site}/pilot?interest=authority#contact` },
)}
${foresightSection}
${
  r.compliance?.length
    ? `<section>
  <h2>Compliance readiness</h2>
  <table><thead><tr><th>Framework</th><th class="num">Evidenced</th><th class="num">Partly</th><th class="num">Gaps</th></tr></thead><tbody>${r.compliance
    .map((c) => `<tr><td>${esc(c.framework.name)}</td><td class="num">${c.counts.evidenced}</td><td class="num">${c.counts.partial}</td><td class="num">${c.counts.gap}</td></tr>`)
    .join('')}</tbody></table>
  <p class="dim">Provision by provision, with what to fix: <code>mastyf-ai compliance --open</code></p>
</section>`
    : ''
}
${r.signedReceipts ? '' : locked(
  'Signed audit trail',
  'A tamper-evident receipt for every decision: what was judged (as a fingerprint, never the data), what was decided, by which model and policy, and when. Built to support HIPAA audit controls and SOC 2 evidence.',
  { label: 'See the Team and Enterprise plans', href: `${site}/pricing` },
)}
<footer>Made on this machine by <code>mastyf-ai weekly-report</code>; the report itself is not uploaded anywhere. Print to PDF from your browser to share it.</footer>
</main>
</body>
</html>
`;
}
