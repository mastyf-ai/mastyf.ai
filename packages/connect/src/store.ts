/** Everything this program keeps, all under ~/.mastyf-ai/foresight-connect (owner-only). */
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_URL = 'https://api.mastyf.ai';

export interface Settings {
  key: string;
  url?: string;
  mode: 'shadow' | 'enforce';
  /** What happens to a call when Foresight-L gives no answer, in enforce mode. */
  onError: 'allow' | 'block';
}

export const baseDir = (home: string) => path.join(home, '.mastyf-ai', 'foresight-connect');
export const programPath = (home: string) => path.join(baseDir(home), 'mastyf-connect.cjs');

/** The pip package's copy of Node, apart from the folder above so that a running agent can't stop an undo on Windows. */
export const nodeDir = (home: string) => path.join(home, '.mastyf-ai', 'node');

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function writePrivate(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Written aside, then moved into place: a proxy reading it now sees the old or the new settings, never half of them.
  const draft = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(draft, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  try {
    fs.renameSync(draft, file);
  } catch (err) {
    fs.rmSync(draft, { force: true });
    throw err;
  }
}

const settingsPath = (home: string) => path.join(baseDir(home), 'settings.json');

export function readSettings(home: string): Settings | null {
  const s = readJson<Partial<Settings>>(settingsPath(home));
  if (typeof s?.key !== 'string' || !s.key.startsWith('fsk_')) return null;
  return { key: s.key, url: s.url, mode: s.mode === 'enforce' ? 'enforce' : 'shadow', onError: s.onError === 'block' ? 'block' : 'allow' };
}

/** For a running proxy: tells settings that are missing from settings that cannot be read. */
export const settingsNow = (home: string): Settings | 'unreadable' | null => readSettings(home) ?? (fs.existsSync(settingsPath(home)) ? 'unreadable' : null);

export const saveSettings = (home: string, s: Settings) => writePrivate(settingsPath(home), s);

/** The key only ever goes to an https address, or to this machine. */
export function apiUrl(url = DEFAULT_URL): string {
  const u = new URL(url);
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('the Foresight-L address must be https');
  return url.replace(/\/+$/, '');
}
