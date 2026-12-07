'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Receipt } from '@/lib/foresight/console/types';
import { api, ApiError } from './kit';

/**
 * The newest `window` decision receipts, kept current: the first load takes the tail, later polls ask only for
 * receipts after the newest seq held. Receipts are signed and chained, so the browser can check every one.
 */
export function useReceipts(window = 2000, everyMs = 3000, live = true) {
  const [rs, setRs] = useState<Receipt[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const head = useRef(0);
  const busy = useRef(false);
  const tries = useRef(0);

  const pull = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const q: Record<string, number> = head.current ? { after: head.current, limit: 1000 } : { tail: window };
      const { receipts } = await api<{ receipts: Receipt[] }>('receipts', { query: q });
      if (receipts.length) {
        head.current = receipts[receipts.length - 1].body.seq;
        setRs((old) => {
          const seen = new Set(old.map((r) => r.body.seq));
          const merged = [...old, ...receipts.filter((r) => !seen.has(r.body.seq))];
          return merged.length > window ? merged.slice(merged.length - window) : merged;
        });
      }
      setError(null);
      setUpdated(Date.now());
      setLoaded(true);
      tries.current = 0;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(String(e), 0);
      if (err.status === 429 && tries.current < 5) {
        // Rate limited: try again shortly instead of showing an error.
        tries.current++;
        setTimeout(() => void pull(), 800 * 2 ** tries.current);
      } else {
        setError(err);
        setLoaded(true);
      }
    } finally {
      busy.current = false;
    }
  }, [window]);

  useEffect(() => {
    void pull();
    if (!live) return;
    const id = setInterval(() => document.visibilityState === 'visible' && void pull(), everyMs);
    return () => clearInterval(id);
  }, [pull, everyMs, live]);

  return { receipts: rs, error, updated, loaded, reload: pull };
}
