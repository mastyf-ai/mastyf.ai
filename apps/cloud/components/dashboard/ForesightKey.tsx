'use client';

import { useState, useTransition } from 'react';
import { revealKeyAction, rotateKeyAction, type KeyResult } from '@/app/dashboard/foresight/actions';

/** Shows the key only when asked, and lets an admin replace it. */
export function ForesightKey({ prefix, canManage }: { prefix: string | null; canManage: boolean }) {
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<KeyResult>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if ('key' in r) setShown(r.key);
      else setError(r.error);
    });

  return (
    <div className="fs-key">
      <code className="fs-key__value">{shown ?? (prefix ? `${prefix}…` : 'Not created yet')}</code>
      {canManage ? (
        <div className="fs-key__actions">
          {shown ? (
            <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(shown)}>
              Copy
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(revealKeyAction)}>
              {prefix ? 'Show key' : 'Create key'}
            </button>
          )}
          {prefix ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => {
                if (confirm('Replace the key? The current one stops working everywhere it is used.')) run(rotateKeyAction);
              }}
            >
              Replace key
            </button>
          ) : null}
        </div>
      ) : (
        <p className="dim">Only workspace admins can see or replace the key.</p>
      )}
      {error ? <p className="notice notice--warn">{error}</p> : null}
    </div>
  );
}
