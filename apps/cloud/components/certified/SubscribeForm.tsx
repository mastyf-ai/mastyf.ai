'use client';

import { useState } from 'react';

export function SubscribeForm({ packageId }: { packageId: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'unavailable'>('idle');
  return (
    <section className="score-side-card card-elevated" id="alerts">
      <h2 className="score-section-title">Get told when a release gets worse</h2>
      <p className="score-section-lead">
        We check for new releases every night. If one scores lower, adds a high-risk tool, changes what an existing tool
        says to the model, adds an install script or loses its provenance, you get one email.
      </p>
      {state === 'sent' ? (
        <p className="certified-meta">Check your inbox to confirm.</p>
      ) : (
        <form
          className="subscribe-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setState('sending');
            const res = await fetch('/api/v1/certified/subscribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ package: packageId, email }),
            }).catch(() => null);
            setState(res?.ok ? 'sent' : res?.status === 503 ? 'unavailable' : 'error');
          }}
        >
          <label className="sr-only" htmlFor="alert-email">Email</label>
          <input
            id="alert-email"
            type="email"
            required
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="certified-search-input"
          />
          <button type="submit" className="socket-search-btn" disabled={state === 'sending'}>
            {state === 'sending' ? 'Sending…' : 'Alert me'}
          </button>
        </form>
      )}
      {state === 'error' ? <p role="alert" className="certified-error">Could not send the confirmation. Try again later.</p> : null}
      {state === 'unavailable' ? <p role="alert" className="certified-error">Email alerts are not available right now.</p> : null}
    </section>
  );
}
