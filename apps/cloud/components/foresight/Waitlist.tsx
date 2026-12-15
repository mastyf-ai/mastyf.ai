'use client';

import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { PILOT_CONTACT } from '@/lib/product-links';
import { track } from '@vercel/analytics';

export const WAITLIST_SURFACES = ['Shell & code', 'Databases', 'Payments', 'Email', 'SaaS APIs', 'MCP servers', 'Cloud & identity', 'Browser'] as const;

/** Foresight-L pilot request (enterprise / guided pilots). Posts to /api/v1/waitlist, which emails the founder. Nothing is stored. */
export function Waitlist() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [surfaces, setSurfaces] = useState<string[]>([]);

  const toggle = (s: string) => setSurfaces((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('sending'); setError('');
    const data = { ...Object.fromEntries(new FormData(e.currentTarget).entries()), surfaces };
    try {
      const res = await fetch('/api/v1/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error || `Something went wrong. Please email ${PILOT_CONTACT.email}.`); setState('error'); return; }
      track('pilot_request');
      setState('sent');
    } catch {
      setError(`We could not reach our server. Please email ${PILOT_CONTACT.email}.`); setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="wl wl--sent" role="status">
        <span className="wl__tick"><Check size={26} strokeWidth={2} /></span>
        <h3>We have your pilot request.</h3>
        <p>{PILOT_CONTACT.name} will reply personally, usually within one working day, to plan a shadow-mode pilot on the systems you picked. No newsletters.</p>
      </div>
    );
  }

  return (
    <form className="wl" onSubmit={submit}>
      <div className="wl__row">
        <label><span className="wl__lbl">Work email</span><input name="email" type="email" required maxLength={200} autoComplete="email" placeholder="name@company.com" /></label>
        <label><span className="wl__lbl">Company <span className="wl__opt">optional</span></span><input name="company" maxLength={160} autoComplete="organization" /></label>
      </div>
      <div className="wl__row">
        <label><span className="wl__lbl">Name <span className="wl__opt">optional</span></span><input name="name" maxLength={120} autoComplete="name" /></label>
        <label><span className="wl__lbl">Role <span className="wl__opt">optional</span></span><input name="role" maxLength={120} autoComplete="organization-title" placeholder="CISO, platform lead, founder…" /></label>
      </div>
      <fieldset className="wl__chips">
        <legend className="wl__lbl">Where do your agents act? <span className="wl__opt">optional</span></legend>
        {WAITLIST_SURFACES.map((s) => (
          <button key={s} type="button" aria-pressed={surfaces.includes(s)} className={surfaces.includes(s) ? 'is-on' : ''} onClick={() => toggle(s)}>{s}</button>
        ))}
      </fieldset>
      <label className="wl__hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {state === 'error' && <p className="wl__error" role="alert">{error}</p>}
      <div className="wl__foot">
        <button type="submit" className="sbtn sbtn--primary wl__submit" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : <>Request a paid pilot <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></>}
        </button>
        <p>Only your email is required. We never share your details. Want to start now instead? Pick an API plan above.</p>
      </div>
    </form>
  );
}
