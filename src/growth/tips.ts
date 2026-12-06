/**
 * One-line pointers to what Mastyf's paid products would add, shown only at a moment they are
 * relevant (after a check finds something, after connecting, when a would-block shows up) and at
 * most once per tip per week. Never in CI or when output is not a terminal.
 * Turn them all off with MASTYF_NO_TIPS=1.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface TipOptions {
  env?: NodeJS.ProcessEnv;
  home?: string;
  now?: Date;
  /** Minimum days between two showings of the same tip. */
  everyDays?: number;
  write?: (line: string) => void;
  /** Tests and `--tips` force them on in a non-terminal. */
  force?: boolean;
}

export function tipsDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const off = (v: string | undefined) => v === '1' || v === 'true';
  return off(env.MASTYF_NO_TIPS) || off(env.CI) || off(env.MASTYF_AI_NO_TIPS);
}

const stateFile = (home: string) => path.join(home, '.mastyf-ai', 'tips.json');

function readState(home: string): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(stateFile(home), 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

/** Shows `text` once if this tip is due. Returns whether it was shown. */
export function tip(id: string, text: string, opts: TipOptions = {}): boolean {
  const env = opts.env ?? process.env;
  if (tipsDisabled(env)) return false;
  if (!opts.force && !process.stderr.isTTY) return false;
  const home = opts.home ?? os.homedir();
  const now = opts.now ?? new Date();
  const state = readState(home);
  const last = state[id] ? Date.parse(state[id]!) : NaN;
  if (Number.isFinite(last) && now.getTime() - last < (opts.everyDays ?? 7) * 86_400_000) return false;
  (opts.write ?? ((l: string) => process.stderr.write(l + '\n')))(`  → ${text}  (hide tips: MASTYF_NO_TIPS=1)`);
  try {
    fs.mkdirSync(path.dirname(stateFile(home)), { recursive: true, mode: 0o700 });
    fs.writeFileSync(stateFile(home), JSON.stringify({ ...state, [id]: now.toISOString() }, null, 2) + '\n', { mode: 0o600 });
  } catch {
    /* a tip may show again; never fail the command */
  }
  return true;
}
