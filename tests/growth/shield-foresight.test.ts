/** Foresight-L settings in the Shield app, and that agent proxies (which read the shared file) see them. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectiveForesightEnv } from '../../src/extensions/foresight.js';

const require = createRequire(import.meta.url);
const fsSettings = require('../../apps/mastyf-shield-desktop/foresight-settings.cjs');

let home: string;
let userData: string;
const keychain = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(`enc:${s}`),
  decryptString: (b: Buffer) => b.toString().replace(/^enc:/, ''),
};

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'shield-fs-'));
  userData = path.join(home, 'userData');
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

describe('Shield Foresight-L settings', () => {
  it('keeps the key in the keychain, gives the engine its settings, and mirrors them for agent proxies', () => {
    fsSettings.write(userData, keychain, { key: 'fsk_abc', mode: 'enforce', source: 'plan', plan: 'team' }, home);
    const stored = fs.readFileSync(path.join(userData, 'foresight.json'), 'utf8');
    expect(stored).not.toContain('fsk_abc');
    expect(fsSettings.read(userData, keychain)).toMatchObject({ key: 'fsk_abc', mode: 'enforce', source: 'plan', plan: 'team' });
    expect(fsSettings.envFor(fsSettings.read(userData, keychain))).toMatchObject({ MASTYF_FORESIGHT_KEY: 'fsk_abc', MASTYF_FORESIGHT_MODE: 'enforce' });
    // a proxy an agent started reads the shared file
    expect(effectiveForesightEnv({}, home)).toMatchObject({ MASTYF_FORESIGHT_KEY: 'fsk_abc', MASTYF_FORESIGHT_MODE: 'enforce' });
    // Windows has no Unix file modes (stat reports 0o666), so the owner-only check is for Linux and macOS.
    if (process.platform !== 'win32') {
      expect(fs.statSync(fsSettings.sharedFile(home)).mode & 0o777).toBe(0o600);
    }
  });

  it('turning off removes only what Shield wrote', () => {
    fsSettings.write(userData, keychain, { key: 'fsk_abc' }, home);
    fsSettings.clear(userData, home);
    expect(fs.existsSync(fsSettings.sharedFile(home))).toBe(false);
    fs.mkdirSync(path.dirname(fsSettings.sharedFile(home)), { recursive: true });
    fs.writeFileSync(fsSettings.sharedFile(home), JSON.stringify({ key: 'fsk_cli' }));
    fsSettings.clear(userData, home);
    expect(fs.existsSync(fsSettings.sharedFile(home))).toBe(true);
    expect(fsSettings.envFor(null)).toEqual({});
  });

  it('refuses a key that is not a Foresight-L key', () => {
    expect(() => fsSettings.write(userData, keychain, { key: 'sk-other' }, home)).toThrow(/fsk_/);
  });

  it("fetches the plan's key with the license key and device", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ key: 'fsk_plan', url: 'https://api.mastyf.ai', plan: 'developer' }), { status: 200 }));
    const r = await fsSettings.fetchPlanKey({ site: 'https://www.mastyf.ai/', licenseKey: 'MG-1', device: 'dev-1', fetchImpl });
    expect(r).toEqual({ ok: true, key: 'fsk_plan', url: 'https://api.mastyf.ai', plan: 'developer' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://www.mastyf.ai/api/v1/foresight/key');
    expect(init.headers).toMatchObject({ authorization: 'Bearer MG-1', 'x-mastyf-device': 'dev-1' });
    const unpaid = vi.fn(async () => new Response(JSON.stringify({ error: 'Foresight-L comes with the paid plans.' }), { status: 402 }));
    expect(await fsSettings.fetchPlanKey({ site: 'https://x', licenseKey: 'MG-1', fetchImpl: unpaid })).toMatchObject({ ok: false, status: 402 });
    expect(await fsSettings.fetchPlanKey({ site: 'https://x', licenseKey: null })).toMatchObject({ ok: false });
  });
});
