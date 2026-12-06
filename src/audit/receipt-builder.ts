/**
 * Signed, hash-chained receipts for every tool-call decision the proxy makes (allowed or blocked).
 *
 * - One Ed25519 key per machine (~/.mastyf-ai/receipt-key.pem, mode 0600; public half in .pub).
 * - One chain per proxy process: receipts/<start>-<pid>.jsonl. Each receipt carries the hash of the one
 *   before it in the same file, so deleting, reordering or editing a receipt breaks the chain, and the
 *   signature over each receipt means nobody without the key can write a new one.
 * - Verification checks every chain against the machine's stored public key, never a key a receipt
 *   brings with it.
 * - Reasons are secret-redacted before signing; no arguments are stored.
 * Off with MASTYF_AI_RECEIPTS=false. Directory: $MASTYF_AI_HOME (Shield sets it) or ~/.mastyf-ai.
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { redactSecretsInText } from '../utils/audit-args-snapshot.js';

export interface Receipt {
  action: 'block' | 'pass';
  toolName: string;
  serverName: string;
  rule: string;
  reason: string;
  timestamp: string;
  requestId: string;
  previousReceiptHash: string | null;
}

export interface SignedReceipt extends Receipt {
  /** This process's chain; every receipt in one file shares it. */
  chain?: string;
  signature: string;
  receiptHash: string;
  publicKey: string;
  chainIndex: number;
}

export interface ChainCheck {
  file: string;
  receipts: number;
  valid: boolean;
  error?: string;
}

export interface ReceiptsVerification {
  present: boolean;
  files: number;
  receipts: number;
  /** Every chain is intact and every signature is from this machine's key. */
  valid: boolean;
  /** No public key found to check against. */
  noKey: boolean;
  chains: ChainCheck[];
}

const home = () => process.env.MASTYF_AI_HOME?.trim() || join(homedir(), '.mastyf-ai');
export const receiptsDir = (base: string = home()) => join(base, 'receipts');
export const receiptKeyPath = (base: string = home()) => join(base, 'receipt-key.pem');

export function receiptsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MASTYF_AI_RECEIPTS !== 'false' && env.MASTYF_AI_RECEIPTS !== '0';
}

let state: { base: string; file: string; chain: string; lastHash: string | null; index: number } | null = null;
let keyPair: { base: string; publicKey: string; privateKey: string } | null = null;

function loadOrGenerateKeys(base: string): { publicKey: string; privateKey: string } {
  if (keyPair?.base === base) return keyPair;
  const keyPath = receiptKeyPath(base);
  const readExisting = () => {
    const privateKey = readFileSync(keyPath, 'utf-8');
    let publicKey = '';
    try {
      publicKey = readFileSync(keyPath + '.pub', 'utf-8');
    } catch {
      publicKey = createPublicKey(createPrivateKey(privateKey)).export({ type: 'spki', format: 'pem' }).toString();
    }
    return { base, privateKey, publicKey };
  };
  try {
    keyPair = readExisting();
    return keyPair;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  mkdirSync(dirname(keyPath), { recursive: true, mode: 0o700 });
  try {
    // 'wx': only if nothing is there (no following a planted symlink); 0600: this user only.
    writeFileSync(keyPath, privateKey, { encoding: 'utf-8', flag: 'wx', mode: 0o600 });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      keyPair = readExisting(); // another process created it first: share that key
      return keyPair;
    }
    throw err;
  }
  writeFileSync(keyPath + '.pub', publicKey, 'utf-8');
  keyPair = { base, privateKey, publicKey };
  return keyPair;
}

function body(r: Receipt & { chain?: string; chainIndex: number }): string {
  // The signed content: everything but the signature, hash and public key, in a fixed order.
  return JSON.stringify({
    chain: r.chain ?? null,
    chainIndex: r.chainIndex,
    action: r.action,
    toolName: r.toolName,
    serverName: r.serverName,
    rule: r.rule,
    reason: r.reason,
    timestamp: r.timestamp,
    requestId: r.requestId,
    previousReceiptHash: r.previousReceiptHash,
  });
}

export function buildReceipt(input: Omit<Receipt, 'previousReceiptHash'>): SignedReceipt {
  const base = home();
  const keys = loadOrGenerateKeys(base);
  if (!state || state.base !== base) {
    const start = new Date().toISOString().replace(/[:.]/g, '-');
    const chain = `${start}-${process.pid}-${randomUUID().slice(0, 8)}`;
    mkdirSync(receiptsDir(base), { recursive: true, mode: 0o700 });
    state = { base, chain, file: join(receiptsDir(base), `${chain}.jsonl`), lastHash: null, index: 0 };
  }
  const receipt = {
    ...input,
    reason: redactSecretsInText(String(input.reason ?? '')).slice(0, 500),
    chain: state.chain,
    chainIndex: state.index,
    previousReceiptHash: state.lastHash,
  };
  const content = body(receipt);
  const receiptHash = createHash('sha256').update(content).digest('hex');
  const signature = sign(null, Buffer.from(content), keys.privateKey).toString('base64');
  const signed: SignedReceipt = { ...receipt, signature, receiptHash, publicKey: keys.publicKey };
  appendFileSync(state.file, JSON.stringify(signed) + '\n', { encoding: 'utf-8', mode: 0o600 });
  state.lastHash = receiptHash;
  state.index++;
  return signed;
}

/** One receipt against a trusted public key (PEM). */
export function verifyReceipt(signed: SignedReceipt, trustedPublicKey?: string): boolean {
  const key = trustedPublicKey ?? signed.publicKey;
  if (!key || (trustedPublicKey && signed.publicKey && signed.publicKey.trim() !== trustedPublicKey.trim())) return false;
  const content = body(signed);
  if (createHash('sha256').update(content).digest('hex') !== signed.receiptHash) return false;
  try {
    return verify(null, Buffer.from(content), key, Buffer.from(signed.signature, 'base64'));
  } catch {
    return false;
  }
}

/** Every chain in the receipts folder, against this machine's public key. */
export function verifyReceipts(base: string = home()): ReceiptsVerification {
  const dir = receiptsDir(base);
  const out: ReceiptsVerification = { present: false, files: 0, receipts: 0, valid: true, noKey: false, chains: [] };
  if (!existsSync(dir)) return out;
  let trusted = '';
  try {
    trusted = readFileSync(receiptKeyPath(base) + '.pub', 'utf-8');
  } catch {
    try {
      trusted = createPublicKey(createPrivateKey(readFileSync(receiptKeyPath(base), 'utf-8'))).export({ type: 'spki', format: 'pem' }).toString();
    } catch {
      trusted = '';
    }
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort();
  for (const f of files) {
    const lines = readFileSync(join(dir, f), 'utf-8').split('\n').filter(Boolean);
    const check: ChainCheck = { file: f, receipts: lines.length, valid: true };
    let prev: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      let r: SignedReceipt;
      try {
        r = JSON.parse(lines[i]!) as SignedReceipt;
      } catch {
        check.valid = false;
        check.error = `line ${i + 1}: not JSON`;
        break;
      }
      if (r.chainIndex !== i) {
        check.valid = false;
        check.error = `line ${i + 1}: expected receipt ${i}, found ${r.chainIndex} (missing or reordered)`;
        break;
      }
      if (r.previousReceiptHash !== prev) {
        check.valid = false;
        check.error = `line ${i + 1}: does not follow the receipt before it`;
        break;
      }
      if (!trusted || !verifyReceipt(r, trusted)) {
        check.valid = false;
        check.error = trusted ? `line ${i + 1}: signature or content does not match` : 'no public key on this machine to check against';
        break;
      }
      prev = r.receiptHash;
    }
    out.chains.push(check);
    out.files++;
    out.receipts += lines.length;
    out.valid &&= check.valid;
  }
  out.present = out.receipts > 0;
  out.noKey = out.present && !trusted;
  return out;
}

/** Backwards-compatible summary of every chain. */
export function verifyChain(): { valid: boolean; chainLength: number; tampered: boolean } {
  const v = verifyReceipts();
  return { valid: v.valid, chainLength: v.receipts, tampered: !v.valid };
}

/** Deletes whole chain files older than the retention period (never part of a chain). */
export function pruneReceipts(retentionDays: number, base: string = home(), now = Date.now()): number {
  const dir = receiptsDir(base);
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    try {
      if (f.endsWith('.jsonl') && now - statSync(p).mtimeMs > retentionDays * 86_400_000) {
        rmSync(p);
        n++;
      }
    } catch {
      /* skip */
    }
  }
  return n;
}

/** For tests: start a fresh chain. */
export function resetReceiptChainForTests(): void {
  state = null;
  keyPair = null;
}
