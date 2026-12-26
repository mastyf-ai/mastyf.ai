/**
 * The commands that show what Mastyf's hosted products would add, on the user's own setup:
 * login, check (Certified), damage (worst case), shadow (Protocol X), weekly-report, ci-check and
 * shield (the desktop app). All local-first; anything that talks to mastyf.ai says so.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { Command } from 'commander';
import chalk from 'chalk';
import { cloudFetch, cloudLink, reportStage, DEFAULT_SITE } from '../growth/cloud.js';
import { installedServers, type InstalledServer } from '../growth/inventory.js';
import { concerns, CONCERN_TEXT, gradeBelow, lookupCertified, resultKey, type CertifiedResult } from '../growth/certified-check.js';
import { buildDamageMap, CAPABILITY_ORDER, CAPABILITY_TEXT, headline, readToolList, type DamageMap } from '../growth/damage-map.js';
import { calledToolsByServer, readLocalActivity } from '../growth/local-activity.js';
import { describeShadow, setShadow, shadowStatus, type ShadowStatus } from '../growth/shadow.js';
import { loadBrandMarks, renderWeeklyReport } from '../growth/weekly-report.js';
import { renderCiComment, repoServers } from '../growth/ci-check.js';
import { detectShield, engineMismatch, readHandoff, requestHandoff } from '../growth/shield-link.js';
import { tip } from '../growth/tips.js';
import { readSavedForesight, saveForesight, savedConfigPath, foresightUrl, effectiveForesightEnv } from '../extensions/foresight.js';
import { gatherEvidence } from '../growth/compliance/evidence.js';
import { checkClock } from '../growth/compliance/host-checks.js';
import { assess, FRAMEWORKS, frameworksFor, type FrameworkId } from '../growth/compliance/frameworks.js';
import { evidenceDigest, renderCompliancePack, STATUS_LABEL } from '../growth/compliance/pack.js';

const site = () => cloudLink().baseUrl || DEFAULT_SITE;

export function damageFor(servers: InstalledServer[], home = os.homedir()): DamageMap {
  const called = calledToolsByServer(readLocalActivity({ days: 30 }));
  return buildDamageMap(
    servers.map((s) => ({
      name: s.name,
      agent: s.agentName,
      packageId: s.pkg?.id ?? null,
      tools: readToolList(s.name, home),
      calledTools: called.get(s.name),
    })),
  );
}

function printCertified(servers: InstalledServer[], results: Map<string, CertifiedResult> | null): number {
  let worrying = 0;
  for (const s of servers) {
    const c = s.pkg ? results?.get(resultKey(s.pkg)) : undefined;
    const w = concerns(c);
    if (w.length) worrying++;
    const label = `${s.name} ${chalk.dim(`(${s.agentName})`)}`;
    const prot = s.wrappedBy ? chalk.green(s.wrappedBy === 'shield' ? 'Shield' : 'protected') : s.transport === 'http' ? chalk.dim('remote') : chalk.yellow('not protected');
    if (!s.pkg) {
      console.log(`  ${label}  ${chalk.dim('local or remote server, nothing to look up')}  ${prot}`);
      continue;
    }
    const grade = c?.status === 'scored' ? `${c.grade} (${c.score})` : chalk.dim('not scored yet, queued for tonight');
    const ver = c?.status === 'scored' && c.outdated ? chalk.dim(` newest ${c.latestVersion}`) : '';
    console.log(`  ${label}  ${s.pkg.id}${s.pkg.version ? '@' + s.pkg.version : ''}  ${w.length ? chalk.red(grade) : grade}${ver}  ${prot}`);
    if (w.length) console.log(chalk.red(`      ${w.map((x) => CONCERN_TEXT[x]).join('; ')}`) + (c?.url ? chalk.dim(`  ${site()}${c.url}`) : ''));
  }
  return worrying;
}

/** After `connect`/`onboard`: a short check of what was just protected, and at most a couple of tips. */
export async function afterConnect(opts: { home?: string } = {}): Promise<void> {
  const home = opts.home ?? os.homedir();
  try {
    const servers = installedServers(home);
    const pkgs = servers.flatMap((s) => (s.pkg ? [s.pkg] : []));
    if (pkgs.length) {
      const r = await lookupCertified(cloudLink(process.env, home), pkgs);
      if (r.ok) {
        const flagged = servers.filter((s) => s.pkg && concerns(r.results.get(resultKey(s.pkg))).length);
        if (flagged.length) {
          console.error(chalk.yellow(`\n${flagged.length === 1 ? '1 of your MCP servers has' : `${flagged.length} of your MCP servers have`} something to look at in Mastyf Certified:`));
          printCertified(flagged, r.results);
        }
        void reportStage('certified_check', { home });
      }
    }
    const line = headline(damageFor(servers, home));
    if (line) tip('damage', `${line} See it: mastyf-ai damage`, { home });
    const shield = detectShield({ home });
    const apps = new Set(servers.filter((s) => s.transport === 'stdio').map((s) => s.agentName));
    if (!shield.installed && apps.size > 0) {
      tip('shield-offer', `Mastyf Shield protects ${apps.size === 1 ? 'this app' : `these ${apps.size} apps`} from one window: ${site()}/download`, { home });
    }
    if (!cloudLink(process.env, home).key) {
      tip('shadow-offer', 'See what Protocol X would stop in your own traffic, free: mastyf-ai login --key <key>, then mastyf-ai shadow on', { home });
    }
  } catch {
    /* nudges never fail a command */
  }
}

export function registerGrowthCommands(program: Command, version: string): void {
  program
    .command('login')
    .description('Link this machine to your mastyf.ai workspace (for activity, shadow verdicts); changes no agent')
    .requiredOption('--key <key>', 'Workspace key from mastyf.ai → Settings')
    .action(async (opts: { key: string }) => {
      const { saveConnectKey, announce } = await import('../connect/connect.js');
      const home = os.homedir();
      const state = saveConnectKey(home, opts.key.trim());
      const ok = await announce({ key: state.key!, instanceId: state.instanceId, version, baseUrl: site(), hostname: os.hostname() });
      console.error(ok ? chalk.green('Linked to mastyf.ai.') : chalk.yellow('Key saved; mastyf.ai could not be reached, it will catch up.'));
      if (ok) void reportStage('connected', { home });
      console.error(chalk.dim('Protect your agents with: mastyf-ai connect   ·   Shadow verdicts: mastyf-ai shadow on'));
    });

  program
    .command('check')
    .description('Check the MCP servers on this machine against Mastyf Certified (free, no key)')
    .option('--json', 'Print JSON')
    .option('--fail-under <grade>', 'Exit 2 when a server grades below this (A+, A, B, C, D)')
    .action(async (opts: { json?: boolean; failUnder?: string }) => {
      const servers = installedServers();
      const pkgs = servers.flatMap((s) => (s.pkg ? [s.pkg] : []));
      const r = pkgs.length ? await lookupCertified(cloudLink(), pkgs) : ({ ok: true, results: new Map() } as const);
      if (opts.json) {
        console.log(JSON.stringify({ servers: servers.map((s) => ({ ...s, certified: s.pkg && r.ok ? r.results.get(resultKey(s.pkg)) ?? null : null })), error: r.ok ? null : r.error }, null, 2));
      } else if (servers.length === 0) {
        console.log('No MCP servers found in Claude Desktop, Claude Code, Cursor, Windsurf, Cline, VS Code, Codex or Antigravity.');
      } else {
        console.log(chalk.bold(`MCP servers on this machine (${servers.length})`));
        if (!r.ok) console.log(chalk.yellow(`  Mastyf Certified could not be reached: ${r.error}`));
        const worrying = printCertified(servers, r.ok ? r.results : null);
        console.log(chalk.dim(`\nScores: ${site()}/certified`));
        if (worrying) tip('check-gate', 'Block calls to servers below your bar: add "trust_gate: { min_score: 70 }" to your policy');
      }
      if (r.ok) void reportStage('certified_check');
      if (opts.failUnder && r.ok) {
        const below = servers.filter((s) => s.pkg && gradeBelow(r.results.get(resultKey(s.pkg))?.grade ?? null, opts.failUnder!));
        if (below.length) process.exit(2);
      }
    });

  program
    .command('damage')
    .description('Worst case: what the agents on this machine can do through their MCP servers')
    .option('--json', 'Print JSON')
    .action(async (opts: { json?: boolean }) => {
      const servers = installedServers();
      const map = damageFor(servers);
      if (opts.json) {
        console.log(JSON.stringify(map, null, 2));
        return;
      }
      const line = headline(map);
      console.log(chalk.bold(line ?? 'Nothing high-impact found in the tools seen so far.'));
      for (const c of CAPABILITY_ORDER) {
        const via = map.reach[c];
        if (!via?.length) continue;
        console.log(`  ${chalk.red('●')} ${CAPABILITY_TEXT[c]}: ${via.join(', ')}`);
        for (const s of map.servers.filter((x) => via.includes(x.server) && x.capabilities[c]?.length)) {
          console.log(chalk.dim(`      ${s.server}: ${s.capabilities[c]!.slice(0, 6).join(', ')}`));
        }
      }
      const guessed = map.servers.filter((s) => s.source === 'kind').map((s) => s.server);
      if (guessed.length) console.log(chalk.dim(`\nJudged by server type until the proxy sees their tools: ${guessed.join(', ')}`));
      void reportStage('damage_map');
      if (line) tip('damage-ceiling', `Make the worst case a small, known number: Mastyf Authority, ${site()}/pilot?interest=authority#contact`);
    });

  const shadow = program.command('shadow').description('Protocol X shadow verdicts: what it would have stopped in your uploaded activity (never blocks)');
  shadow
    .command('on')
    .description('Switch on (free: 500 judgements a month)')
    .action(async () => {
      const r = await setShadow(cloudLink(), true);
      if (!r.ok) {
        console.error(chalk.red(`Could not switch on: ${r.error}`));
        process.exit(1);
      }
      console.error(chalk.green('Shadow verdicts are on.'));
      console.error(chalk.dim('Protocol X will judge the redacted calls this machine already sends, after they ran. Nothing new is uploaded and nothing is blocked.'));
      console.error(chalk.dim('See results: mastyf-ai shadow status   ·   Off (deletes the verdicts): mastyf-ai shadow off'));
    });
  shadow
    .command('off')
    .description('Switch off and delete the verdicts')
    .action(async () => {
      const r = await setShadow(cloudLink(), false);
      if (!r.ok) {
        console.error(chalk.red(`Could not switch off: ${r.error}`));
        process.exit(1);
      }
      console.error(chalk.green('Shadow verdicts are off and deleted.'));
    });
  shadow
    .command('status', { isDefault: true })
    .description('What Protocol X would have stopped')
    .option('--json', 'Print JSON')
    .action(async (opts: { json?: boolean }) => {
      const r = await shadowStatus(cloudLink());
      if (!r.ok) {
        console.error(chalk.red(`Could not read shadow verdicts: ${r.error}`));
        process.exit(1);
      }
      if (opts.json) {
        console.log(JSON.stringify(r.body, null, 2));
        return;
      }
      for (const l of describeShadow(r.body)) console.log(l);
      if (r.body.enabled && r.body.wouldBlockTotal > 0 && r.body.plan === 'free') {
        tip('shadow-upgrade', `Block these before they run: Protocol X is included in Mastyf Shield, ${site()}/pricing`, { everyDays: 3 });
      }
    });

  program
    .command('weekly-report')
    .description('Write an HTML report of this week (activity, servers, worst case); print it to PDF to share')
    .option('--output <file>', 'Where to write it (default ~/.mastyf-ai/reports/weekly-<date>.html)')
    .option('--days <n>', 'How many days', (v) => parseInt(v, 10), 7)
    .option('--open', 'Open it in the browser')
    .action(async (opts: { output?: string; days: number; open?: boolean }) => {
      const home = os.homedir();
      const link = cloudLink();
      const servers = installedServers(home);
      const pkgs = servers.flatMap((s) => (s.pkg ? [s.pkg] : []));
      const cert = pkgs.length ? await lookupCertified(link, pkgs) : ({ ok: true, results: new Map() } as const);
      let shadowBody: ShadowStatus | null = null;
      let shadowNote: string | null = null;
      if (!link.key) shadowNote = 'Link this machine first: mastyf-ai login --key <key>.';
      else {
        const s = await shadowStatus(link);
        if (s.ok) shadowBody = s.body;
        else shadowNote = `Could not read them: ${s.error}.`;
      }
      const now = new Date();
      const evidence = gatherEvidence({ servers, home, now });
      const html = renderWeeklyReport({
        generatedAt: now,
        version,
        hostname: os.hostname(),
        activity: readLocalActivity({ days: opts.days, now }),
        servers,
        certified: cert.ok ? cert.results : null,
        certifiedError: cert.ok ? null : cert.error,
        damage: damageFor(servers, home),
        shadow: shadowBody,
        shadowNote,
        site: link.baseUrl,
        logo: loadBrandMarks(),
        compliance: assess(evidence, FRAMEWORKS),
        signedReceipts: (evidence.receipts.signed.present && evidence.receipts.signed.valid) || (evidence.receipts.shield.present && evidence.receipts.shield.valid),
      });
      const out = path.resolve(opts.output ?? path.join(home, '.mastyf-ai', 'reports', `weekly-${now.toISOString().slice(0, 10)}.html`));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, html, 'utf8');
      console.error(chalk.green(`Report written: ${out}`));
      void reportStage('weekly_report', { home });
      if (opts.open) {
        const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
        spawn(opener, [out], { detached: true, stdio: 'ignore' }).unref();
      }
    });

  program
    .command('ci-check')
    .description('Pull request check: MCP configs in this repo vs the base branch, scored by Mastyf Certified (markdown)')
    .option('--root <dir>', 'Repository root', process.cwd())
    .option('--base <ref>', 'Base ref to compare with (e.g. origin/main)')
    .option('--config <files...>', 'Config files to check (default: the usual .mcp.json, .cursor/mcp.json, …)')
    .option('--output <file>', 'Write the markdown here instead of stdout')
    .option('--fail-under <grade>', 'Fail when an added or changed server grades below this')
    .option('--fail-on-critical', 'Fail on a critical vulnerability or critical sandbox finding in an added or changed server')
    .action(async (opts: { root: string; base?: string; config?: string[]; output?: string; failUnder?: string; failOnCritical?: boolean }) => {
      const root = path.resolve(opts.root);
      const servers = repoServers({ root, base: opts.base ?? null, files: opts.config });
      const pkgs = servers.flatMap((s) => (s.server.pkg && s.change !== 'removed' ? [s.server.pkg] : []));
      const link = cloudLink();
      const cert = pkgs.length ? await lookupCertified(link, pkgs) : ({ ok: true, results: new Map() } as const);
      const { markdown, failures } = renderCiComment(servers, cert.ok ? cert.results : null, {
        site: link.baseUrl,
        failUnder: opts.failUnder ?? null,
        failOnCritical: Boolean(opts.failOnCritical),
        certifiedError: cert.ok ? null : cert.error,
      });
      if (opts.output) fs.writeFileSync(opts.output, markdown, 'utf8');
      else process.stdout.write(markdown);
      void reportStage('ci_check');
      if (failures.length) {
        console.error(chalk.red(`Failing: ${failures.join('; ')}`));
        process.exit(2);
      }
    });

  const foresight = program.command('foresight').description('Foresight-L consequence checks for this machine (paid plans)');
  foresight
    .command('connect')
    .description("Fetch your workspace's Foresight-L key (machine linked with mastyf-ai login) and switch it on")
    .option('--mode <mode>', 'shadow (log only, never blocks) or enforce', 'shadow')
    .option('--key <key>', 'Use this fsk_ key instead of fetching it')
    .action(async (opts: { mode: string; key?: string }) => {
      let mode: 'shadow' | 'enforce' = opts.mode === 'enforce' ? 'enforce' : 'shadow';
      let key = opts.key?.trim();
      let url: string | undefined;
      let plan: string | undefined;
      let shadowOnly = false;
      if (!key) {
        const r = await cloudFetch<{ key: string; url: string; plan: string; monthlyDecisions: number | null; shadowOnly?: boolean }>(cloudLink(), '/api/v1/foresight/key', { auth: true, timeoutMs: 20_000 });
        if (!r.ok) {
          console.error(chalk.red(`Could not get the key: ${r.error}`));
          if (r.status === 402) console.error(chalk.dim(`Foresight-L comes with Developer Pro and Team: ${site()}/pricing`));
          process.exit(1);
        }
        ({ key, url, plan } = r.body);
        shadowOnly = Boolean(r.body.shadowOnly);
      }
      if (shadowOnly && mode === 'enforce') {
        mode = 'shadow';
        console.error(chalk.yellow(`Developer Pro runs Foresight-L in shadow mode (verdicts, no blocking). Blocking comes with Team: ${site()}/pricing`));
      }
      if (!key.startsWith('fsk_')) {
        console.error(chalk.red('That is not a Foresight-L key (they start with fsk_).'));
        process.exit(1);
      }
      const file = saveForesight({ key, url, mode, plan });
      console.error(chalk.green(`Foresight-L is on in ${mode} mode${plan ? ` (${plan} plan)` : ''}.`));
      console.error(chalk.dim(`Saved to ${file} (readable only by you). Restart your agents so their proxies pick it up.`));
      if (mode === 'shadow') console.error(chalk.dim('Shadow mode logs verdicts and never blocks. When you trust them: mastyf-ai foresight mode enforce'));
    });
  foresight
    .command('mode <mode>')
    .description('shadow (log only) or enforce (stop what Foresight-L blocks)')
    .action((mode: string) => {
      const saved = readSavedForesight();
      if (!saved) {
        console.error(chalk.red('Foresight-L is not set up on this machine. Run: mastyf-ai foresight connect'));
        process.exit(1);
      }
      if (mode !== 'shadow' && mode !== 'enforce') {
        console.error(chalk.red('Mode is shadow or enforce.'));
        process.exit(1);
      }
      saveForesight({ ...saved, mode });
      console.error(chalk.green(`Foresight-L mode: ${mode}. Restart your agents to apply.`));
    });
  foresight
    .command('off')
    .description('Remove the saved key from this machine')
    .action(() => {
      fs.rmSync(savedConfigPath(), { force: true });
      console.error(chalk.green('Foresight-L is off on this machine (the key itself still works elsewhere; replace it in the dashboard if needed).'));
    });
  foresight
    .command('status', { isDefault: true })
    .description('Whether Foresight-L is on, its mode, and this month’s usage')
    .action(async () => {
      const env = effectiveForesightEnv();
      const key = env.MASTYF_FORESIGHT_KEY?.trim();
      if (!key) {
        console.log(`Foresight-L is off on this machine. Paid plans include it: mastyf-ai foresight connect  (${site()}/foresight)`);
        return;
      }
      const url = foresightUrl(env);
      console.log(`Foresight-L is on: ${url}, ${env.MASTYF_FORESIGHT_MODE === 'enforce' ? 'enforce' : 'shadow'} mode, key ${key.slice(0, 10)}…`);
      try {
        const res = await fetch(`${url}/v1/usage`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
        if (!res.ok) {
          console.log(chalk.yellow(`The API answered ${res.status}${res.status === 401 ? ': the key was replaced or revoked; run mastyf-ai foresight connect' : ''}.`));
          return;
        }
        const u = (await res.json()) as { month: string; used: number; quota: number; plan: string; last_30_days?: Record<string, number> };
        console.log(`${u.plan === 'starter' ? 'Developer Pro' : u.plan} plan: ${u.used.toLocaleString('en-US')} of ${u.quota >= 1e12 ? 'unlimited' : u.quota.toLocaleString('en-US')} decisions used in ${u.month}.`);
        if (u.quota < 1e12 && u.used >= u.quota) {
          console.log(chalk.red(`This month's decisions are used up: calls continue with Mastyf's local checks only until next month. More with Team: ${site()}/pricing`));
        } else if (u.quota < 1e12 && u.used >= u.quota * 0.8) {
          console.log(chalk.yellow(`${Math.round((u.used / u.quota) * 100)}% used. When they run out, calls continue with Mastyf's local checks only.`));
        }
        if (u.last_30_days) console.log(chalk.dim(`Last 30 days: ${Object.entries(u.last_30_days).map(([k, v]) => `${v} ${k}`).join(', ') || 'no decisions'}`));
      } catch {
        console.log(chalk.yellow('Could not reach the Foresight-L API just now.'));
      }
    });

  program
    .command('compliance')
    .description('Evidence pack: EU AI Act, India DPDP, RBI FREE-AI, CERT-In and SOC 2 provisions mapped to what this deployment records')
    .option('--framework <ids>', `Comma-separated: ${FRAMEWORKS.map((f) => f.id).join(', ')} or all`, 'all')
    .option('--policy <path>', 'Policy YAML the proxy enforces (default MASTYF_AI_POLICY_PATH)')
    .option('--output <file>', 'HTML file (default ~/.mastyf-ai/reports/compliance-<date>.html)')
    .option('--json', 'Print the evidence and assessment as JSON instead')
    .option('--open', 'Open the HTML in the browser')
    .option('--offline', 'Skip the clock check against the NIC/NPL time servers (UDP 123)')
    .option('--data-location <country>', 'Where this machine (and so its log) is, e.g. IN; used for CERT-In Direction (iv)')
    .option('--shield-ledger <file>', "Shield's receipt ledger (default ~/.mastyf/receipts.jsonl)")
    .action(async (opts: { framework: string; policy?: string; output?: string; json?: boolean; open?: boolean; offline?: boolean; dataLocation?: string; shieldLedger?: string }) => {
      const ids = opts.framework === 'all' ? 'all' : (opts.framework.split(',').map((x) => x.trim()) as FrameworkId[]);
      const unknown = ids === 'all' ? [] : ids.filter((id) => !FRAMEWORKS.some((f) => f.id === id));
      if (unknown.length) {
        console.error(chalk.red(`Unknown framework: ${unknown.join(', ')}. Use: ${FRAMEWORKS.map((f) => f.id).join(', ')}, all`));
        process.exit(1);
      }
      const home = os.homedir();
      const clock = await checkClock({ offline: Boolean(opts.offline) });
      const evidence = gatherEvidence({
        servers: installedServers(home),
        policyPath: opts.policy ? path.resolve(opts.policy) : undefined,
        home,
        clock,
        dataLocation: opts.dataLocation ?? null,
        shieldLedger: opts.shieldLedger ? path.resolve(opts.shieldLedger) : undefined,
      });
      const results = assess(evidence, frameworksFor(ids));
      void reportStage('compliance_pack', { home });
      if (opts.json) {
        console.log(
          JSON.stringify(
            {
              evidence,
              evidenceSha256: evidenceDigest(evidence),
              frameworks: results.map((r) => ({
                id: r.framework.id,
                name: r.framework.name,
                counts: r.counts,
                provisions: r.results.map(({ provision: p, assessment: a }) => ({ citation: p.citation, title: p.title, ...a })),
              })),
            },
            null,
            2,
          ),
        );
        return;
      }
      for (const r of results) {
        console.log(chalk.bold(`${r.framework.name}: `) + `${r.counts.evidenced} evidenced, ${r.counts.partial} partly, ${r.counts.gap} gaps, ${r.counts.organisational} your process`);
        for (const { provision: p, assessment: a } of r.results.filter((x) => x.assessment.status === 'gap')) {
          console.log(chalk.red(`  ${STATUS_LABEL.gap}: ${p.citation} ${p.title}`) + (a.action ? chalk.dim(` — ${a.action}`) : ''));
        }
      }
      const html = renderCompliancePack({ evidence, results, hostname: os.hostname(), version, site: site(), logo: loadBrandMarks() });
      const out = path.resolve(opts.output ?? path.join(home, '.mastyf-ai', 'reports', `compliance-${evidence.generatedAt.slice(0, 10)}.html`));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, html, 'utf8');
      console.error(chalk.green(`Evidence pack written: ${out}`));
      if (opts.open) {
        const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
        spawn(opener, [out], { detached: true, stdio: 'ignore' }).unref();
      }
    });

  const shield = program.command('shield').description('The Mastyf Shield desktop app on this machine: status and moving protection to it');
  shield
    .command('status', { isDefault: true })
    .description('Whether Shield is installed and running, and who protects each MCP server')
    .action(() => {
      const home = os.homedir();
      const s = detectShield({ home });
      const handoff = readHandoff(home);
      console.log(
        s.running
          ? chalk.green(`Mastyf Shield ${s.version ?? ''} is running${s.engineVersion ? ` (engine ${s.engineVersion})` : ''}.`)
          : s.installed
            ? `Mastyf Shield is installed${s.installPath ? ` at ${s.installPath}` : ''}, not running.`
            : `Mastyf Shield is not installed. ${site()}/download`,
      );
      if (s.running && engineMismatch(version, s.engineVersion)) {
        console.log(chalk.yellow(`This CLI is ${version}; Shield bundles engine ${s.engineVersion}. Update the older one so both apply the same checks.`));
      }
      if (handoff) console.log(chalk.dim(`Shield took over this machine's protection on ${new Date(handoff.at).toLocaleString()}; the CLI leaves your agents to it.`));
      const servers = installedServers(home).filter((x) => x.transport === 'stdio');
      const by = { cli: 0, shield: 0, none: 0 };
      for (const x of servers) by[x.wrappedBy ?? 'none']++;
      console.log(`MCP servers: ${by.shield} via Shield, ${by.cli} via this CLI, ${by.none} not protected.`);
      if (by.cli > 0 && s.installed && !handoff) console.log(chalk.dim('Move them to Shield: mastyf-ai shield handoff'));
    });
  shield
    .command('handoff')
    .description('Ask Shield to take over the servers this CLI protects (keeps your key and history)')
    .action(async () => {
      const home = os.homedir();
      const s = detectShield({ home });
      if (!s.installed) {
        console.error(chalk.yellow(`Install Mastyf Shield first: ${site()}/download`));
        process.exit(1);
      }
      const file = requestHandoff(home, version);
      console.error(chalk.green('Asked Shield to take over. It moves your servers when it next starts (or within a few seconds if it is running).'));
      console.error(chalk.dim(`Request: ${file}. Restart your agents afterwards so they start through Shield.`));
      void reportStage('shield_handoff', { home });
      if (!s.running && s.installPath && process.platform === 'darwin') {
        spawn('open', ['-a', s.installPath], { detached: true, stdio: 'ignore' }).unref();
      }
    });
  shield
    .command('open')
    .description('Open Shield, or its download page when it is not installed')
    .action(() => {
      const s = detectShield();
      const target = s.installPath ?? `${site()}/download`;
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
      spawn(opener, [target], { detached: true, stdio: 'ignore' }).unref();
    });
}
