'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { PublicKey, Receipt } from '@/lib/foresight/console/types';
import { checkRun, importPublicKey, type Check } from '@/lib/foresight/console/verify';
import { fmt, publicKey } from './kit';

export type RunResult = { checks: Check[]; ok: boolean; gaps: number[]; keyId: string } | { unsupported: true } | null;

/** Checks every receipt held, in this browser, against Mastyf's published key. */
export function useVerified(receipts: Receipt[]): RunResult {
  const [res, setRes] = useState<RunResult>(null);
  const [pk, setPk] = useState<PublicKey | null>(null);
  useEffect(() => {
    publicKey().then(setPk, () => setPk(null));
  }, []);
  const last = receipts.length ? receipts[receipts.length - 1].hash : '';
  useEffect(() => {
    if (!pk || !receipts.length) return;
    let off = false;
    (async () => {
      let key: CryptoKey;
      try {
        key = await importPublicKey(pk.public_key_b64);
      } catch {
        if (!off) setRes({ unsupported: true });
        return;
      }
      const r = await checkRun(receipts, key);
      if (!off) setRes({ ...r, keyId: pk.key_id });
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk, last, receipts.length]);
  return res;
}

export function IntegrityBadge({ result, n }: { result: RunResult; n: number }) {
  if (!n) return <span className="fc-seal">No receipts yet</span>;
  if (!result) return <span className="fc-seal">Checking {fmt(n)} receipts…</span>;
  if ('unsupported' in result) return <span className="fc-seal">This browser cannot check Ed25519 signatures</span>;
  const bad = result.checks.filter((c) => c.why);
  return result.ok ? (
    <Link href="/dashboard/foresight/receipts" className="fc-seal fc-seal--ok">
      ✓ {fmt(n)} receipts verified in your browser · key {result.keyId}
    </Link>
  ) : (
    <Link href="/dashboard/foresight/receipts" className="fc-seal fc-seal--bad">
      ✕ {bad.length ? `${bad.length} receipt(s) fail: ${bad[0].why}` : `gap in the chain at seq ${result.gaps[0]}`}
    </Link>
  );
}
