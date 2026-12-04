'use client';

import { useState } from 'react';

type Finding = { key: string; title: string };

export function DisputeForm({
  packageId,
  version,
  findings,
  signedIn,
  loginHref,
}: {
  packageId: string;
  version: string;
  findings: Finding[];
  signedIn: boolean;
  loginHref: string;
}) {
  const [key, setKey] = useState(findings[0]?.key ?? '');
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [verified, setVerified] = useState(false);
  if (!findings.length) return null;
  if (!signedIn) {
    return (
      <p className="certified-meta">
        Maintainer and think a finding is wrong? <a href={loginHref}>Sign in</a> to dispute it. Disputes are public.
      </p>
    );
  }
  if (state === 'done') {
    return (
      <p className="certified-meta">
        Dispute recorded{verified ? ' and marked as from a verified maintainer (your email matches the registry)' : ''}. It
        is shown below; the finding is removed from the score only if a reviewer upholds it.
      </p>
    );
  }
  return (
    <form
      className="dispute-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setState('sending');
        const res = await fetch('/api/v1/certified/disputes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ package: packageId, version, findingKey: key, reason }),
        }).catch(() => null);
        if (res?.ok) {
          const body = (await res.json()) as { maintainerVerified?: boolean };
          setVerified(Boolean(body.maintainerVerified));
          setState('done');
        } else setState('error');
      }}
    >
      <label htmlFor="dispute-finding">Finding</label>
      <select id="dispute-finding" value={key} onChange={(e) => setKey(e.target.value)} className="certified-search-input">
        {findings.map((f) => <option key={f.key} value={f.key}>{f.title}</option>)}
      </select>
      <label htmlFor="dispute-reason">Why it is wrong (shown publicly)</label>
      <textarea
        id="dispute-reason"
        required
        minLength={20}
        maxLength={2000}
        rows={4}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="certified-search-input"
        placeholder="e.g. This file is a vendored test vector; the key is the public example from RFC 8037 and is never used."
      />
      <button type="submit" className="socket-search-btn" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Submit dispute'}
      </button>
      {state === 'error' ? <p role="alert" className="certified-error">Could not record the dispute.</p> : null}
    </form>
  );
}
