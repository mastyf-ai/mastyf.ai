/**
 * Foresight-L in the Shield app: the key (from the user's plan or pasted), shadow or enforce, and the
 * environment the bundled engine reads (MASTYF_FORESIGHT_*; see src/extensions/foresight.ts).
 * The key is stored with Electron safeStorage (OS keychain) when available, otherwise mode 0600.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FILE = 'foresight.json';
const DEFAULT_URL = 'https://api.mastyf.ai';

function file(userData) {
  return path.join(userData, FILE);
}

/** @param {{ isEncryptionAvailable?: () => boolean, encryptString?: (s: string) => Buffer, decryptString?: (b: Buffer) => string } | null} safe */
function read(userData, safe) {
  try {
    const raw = JSON.parse(fs.readFileSync(file(userData), 'utf-8'));
    let key = null;
    if (raw.keyEnc && safe && safe.isEncryptionAvailable && safe.isEncryptionAvailable()) {
      key = safe.decryptString(Buffer.from(raw.keyEnc, 'base64'));
    } else if (typeof raw.key === 'string') {
      key = raw.key;
    }
    if (!key || !key.startsWith('fsk_')) return null;
    return {
      key,
      mode: raw.mode === 'enforce' ? 'enforce' : 'shadow',
      url: typeof raw.url === 'string' && raw.url ? raw.url : DEFAULT_URL,
      source: raw.source === 'plan' ? 'plan' : 'manual',
      plan: typeof raw.plan === 'string' ? raw.plan : null,
    };
  } catch {
    return null;
  }
}

function write(userData, safe, settings, home) {
  if (!settings.key || !String(settings.key).startsWith('fsk_')) throw new Error('A Foresight-L key starts with fsk_');
  const out = {
    mode: settings.mode === 'enforce' ? 'enforce' : 'shadow',
    url: settings.url || DEFAULT_URL,
    source: settings.source === 'plan' ? 'plan' : 'manual',
    plan: settings.plan || null,
    savedAt: new Date().toISOString(),
  };
  if (safe && safe.isEncryptionAvailable && safe.isEncryptionAvailable()) out.keyEnc = safe.encryptString(settings.key).toString('base64');
  else out.key = settings.key;
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(file(userData), JSON.stringify(out, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(file(userData), 0o600);
  if (home !== false) mirror({ ...settings, mode: out.mode, url: out.url }, home);
}

/**
 * Agents start their own proxies (outside Shield), and those read ~/.mastyf-ai/foresight.json, the
 * same file `mastyf-ai foresight connect` writes. Shield keeps it in step, marked as Shield's.
 */
function sharedFile(home) {
  return path.join(home || os.homedir(), '.mastyf-ai', 'foresight.json');
}

function mirror(settings, home) {
  const f = sharedFile(home);
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    f,
    JSON.stringify({ key: settings.key, url: settings.url || DEFAULT_URL, mode: settings.mode === 'enforce' ? 'enforce' : 'shadow', plan: settings.plan || undefined, writtenBy: 'shield', savedAt: new Date().toISOString() }, null, 2) + '\n',
    { mode: 0o600 },
  );
  fs.chmodSync(f, 0o600);
}

function clear(userData, home) {
  fs.rmSync(file(userData), { force: true });
  try {
    const f = sharedFile(home);
    if (JSON.parse(fs.readFileSync(f, 'utf-8')).writtenBy === 'shield') fs.rmSync(f, { force: true });
  } catch {}
}

/** What the engine gets. Without Shield settings, nothing: the engine then uses ~/.mastyf-ai/foresight.json if any. */
function envFor(settings) {
  if (!settings) return {};
  return {
    MASTYF_FORESIGHT_KEY: settings.key,
    MASTYF_FORESIGHT_MODE: settings.mode,
    MASTYF_FORESIGHT_URL: settings.url,
    MASTYF_FORESIGHT_DISABLE: '',
  };
}

/** The key that comes with the user's plan, fetched from mastyf.ai with Shield's license key. */
async function fetchPlanKey({ site, licenseKey, device, fetchImpl = fetch }) {
  if (!licenseKey) return { ok: false, error: 'Activate Shield with your license key first.' };
  const res = await fetchImpl(`${String(site).replace(/\/+$/, '')}/api/v1/foresight/key`, {
    headers: { authorization: `Bearer ${licenseKey}`, ...(device ? { 'x-mastyf-device': device } : {}) },
    signal: AbortSignal.timeout(20000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) return { ok: false, status: res.status, error: (body && body.error) || `mastyf.ai answered ${res.status}` };
  return { ok: true, key: body.key, url: body.url || DEFAULT_URL, plan: body.plan || null };
}

/** This month's usage for a key (shows whether the key works). */
async function usage({ key, url, fetchImpl = fetch }) {
  try {
    const res = await fetchImpl(`${String(url || DEFAULT_URL).replace(/\/+$/, '')}/v1/usage`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, ...(await res.json()) };
  } catch {
    return { ok: false, status: 0 };
  }
}

module.exports = { DEFAULT_URL, read, write, clear, envFor, fetchPlanKey, usage, sharedFile };
