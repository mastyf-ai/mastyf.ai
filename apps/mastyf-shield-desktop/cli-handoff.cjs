/**
 * Shield and the open-source Mastyf CLI on one machine.
 *
 * - Shield announces itself in ~/.mastyf-ai/shield.json while it runs (`mastyf-ai shield status`
 *   reads it, and warns when the CLI and Shield run different engine versions).
 * - When the CLI protects MCP servers, Shield takes them over: at once when the user ran
 *   `mastyf-ai shield handoff`, otherwise after asking once (and again only after 14 days).
 * - On takeover the CLI's local history is copied into Shield's home if Shield has none yet.
 * The file names and marker are shared with src/growth/shield-link.ts.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { adoptCliServers, findCliWrapped } = require('./agent-auto-discovery.cjs');

const ASK_AGAIN_MS = 14 * 86_400_000;

const mastyfAiDir = (home) => path.join(home, '.mastyf-ai');
const presenceFile = (home) => path.join(mastyfAiDir(home), 'shield.json');
const requestFile = (home) => path.join(mastyfAiDir(home), 'handoff-request.json');
const decisionFile = (userData) => path.join(userData, 'cli-handoff.json');

function writePresence({ home = os.homedir(), version, engineVersion, pid = process.pid, now = new Date() }) {
  try {
    fs.mkdirSync(mastyfAiDir(home), { recursive: true, mode: 0o700 });
    fs.writeFileSync(
      presenceFile(home),
      JSON.stringify({ app: 'mastyf-shield', version: version || null, engineVersion: engineVersion || null, pid, startedAt: now.toISOString() }, null, 2) + '\n',
      { mode: 0o600 },
    );
    return true;
  } catch {
    return false;
  }
}

/** Removes the announcement, but only our own (a second Shield may have replaced it). */
function clearPresence({ home = os.homedir(), pid = process.pid } = {}) {
  try {
    const raw = JSON.parse(fs.readFileSync(presenceFile(home), 'utf-8'));
    if (raw && raw.pid === pid) fs.rmSync(presenceFile(home), { force: true });
  } catch {}
}

/** The engine version Shield bundles (the open-source package inside extraResources/stack/bff). */
function engineVersionOf(bffRoot) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(bffRoot || '', 'package.json'), 'utf-8')).version;
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

function handoffRequested(home = os.homedir()) {
  return fs.existsSync(requestFile(home));
}

function readDecision(userData) {
  try {
    return JSON.parse(fs.readFileSync(decisionFile(userData), 'utf-8'));
  } catch {
    return null;
  }
}

function writeDecision(userData, choice, now = new Date()) {
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(decisionFile(userData), JSON.stringify({ choice, at: now.toISOString() }, null, 2) + '\n');
  } catch {}
}

function shouldAsk(decision, now = new Date()) {
  if (!decision || decision.choice !== 'later') return true;
  const at = Date.parse(decision.at);
  return !Number.isFinite(at) || now.getTime() - at >= ASK_AGAIN_MS;
}

/**
 * Copies the CLI's history database into Shield's home when Shield has none yet, so the activity
 * a user already has carries over. Never overwrites Shield's own.
 */
function importCliHistory({ home = os.homedir(), shieldHistoryDb }) {
  const from = path.join(mastyfAiDir(home), 'history.db');
  if (!shieldHistoryDb || path.resolve(from) === path.resolve(shieldHistoryDb)) return { imported: false, reason: 'same-file' };
  if (!fs.existsSync(from)) return { imported: false, reason: 'no-cli-history' };
  if (fs.existsSync(shieldHistoryDb)) return { imported: false, reason: 'shield-has-history' };
  fs.mkdirSync(path.dirname(shieldHistoryDb), { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(from + suffix)) fs.copyFileSync(from + suffix, shieldHistoryDb + suffix);
  }
  return { imported: true, from };
}

/**
 * One pass: take over the CLI's servers if asked to (or the user agrees). `ask` shows the question
 * and resolves 'move' or 'later'; it is not called when the user already asked from the CLI.
 */
async function runHandoff({ home = os.homedir(), userData, repoRoot, policyPath, shieldHistoryDb, ask, now = new Date(), clients }) {
  const requested = handoffRequested(home);
  const wrapped = findCliWrapped({ home, clients });
  if (!requested && wrapped.length === 0) return { action: 'none' };
  if (!requested) {
    if (!shouldAsk(readDecision(userData), now)) return { action: 'skipped' };
    const agents = [...new Set(wrapped.map((w) => path.basename(path.dirname(w.configPath)) || w.configPath))];
    const answer = ask ? await ask({ count: wrapped.length, agents, servers: wrapped.map((w) => w.name) }) : 'later';
    if (answer !== 'move') {
      writeDecision(userData, 'later', now);
      return { action: 'declined' };
    }
  }
  const result = adoptCliServers({ home, repoRoot, policyPath, now, clients });
  const history = importCliHistory({ home, shieldHistoryDb });
  writeDecision(userData, 'moved', now);
  return { action: 'moved', adopted: result.adopted, skipped: result.skipped, history };
}

module.exports = {
  ASK_AGAIN_MS,
  presenceFile,
  requestFile,
  writePresence,
  clearPresence,
  engineVersionOf,
  handoffRequested,
  readDecision,
  writeDecision,
  shouldAsk,
  importCliHistory,
  runHandoff,
};
