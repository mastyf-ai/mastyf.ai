/**
 * Offline checks for Foresight-L decision receipts, with Web Crypto (browser and Node alike).
 * hash = SHA-256 of the canonical JSON of the body (keys sorted, no whitespace, UTF-8);
 * sig  = Ed25519 over the 32 hash bytes, base64url; body.prev = the previous receipt's hash.
 */
import type { Receipt } from './types';

export const GENESIS = '0'.repeat(64);

export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToBytes(h: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function importPublicKey(publicKeyB64url: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', b64urlToBytes(publicKeyB64url), { name: 'Ed25519' }, false, ['verify']);
}

export type Check = { seq: number; id: string; hashOk: boolean; sigOk: boolean; linkOk: boolean | null; why: string | null };

export async function checkReceipt(r: Receipt, key: CryptoKey, prevHash: string | null): Promise<Check> {
  const b = r.body;
  let hashOk = false;
  let sigOk = false;
  try {
    hashOk = (await sha256Hex(canonical(b))) === r.hash;
    sigOk = /^[0-9a-f]{64}$/.test(r.hash) && (await crypto.subtle.verify({ name: 'Ed25519' }, key, b64urlToBytes(r.sig), hexToBytes(r.hash)));
  } catch {
    /* reported below */
  }
  const linkOk = prevHash === null ? null : b.prev === prevHash;
  const why = !hashOk
    ? 'the contents were changed after signing'
    : !sigOk
      ? 'the signature does not match'
      : linkOk === false
        ? 'it does not point at the receipt before it'
        : null;
  return { seq: b.seq, id: b.id, hashOk, sigOk, linkOk, why };
}

/**
 * Checks a run of consecutive receipts. The first link is checked against the genesis hash when the run starts
 * at seq 1, otherwise it is taken on trust (the console usually holds only the newest receipts).
 */
export async function checkRun(rs: Receipt[], key: CryptoKey): Promise<{ checks: Check[]; ok: boolean; gaps: number[] }> {
  const checks: Check[] = [];
  const gaps: number[] = [];
  let prev: string | null = rs[0]?.body.seq === 1 ? GENESIS : null;
  let lastSeq: number | null = null;
  for (const r of rs) {
    if (lastSeq !== null && r.body.seq !== lastSeq + 1) {
      gaps.push(r.body.seq);
      prev = null;
    }
    const c = await checkReceipt(r, key, prev);
    checks.push(c);
    prev = r.hash;
    lastSeq = r.body.seq;
  }
  return { checks, ok: checks.every((c) => c.why === null) && gaps.length === 0, gaps };
}
