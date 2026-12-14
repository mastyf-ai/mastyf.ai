'use client';

import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { INTERESTS, WAITLIST_ONLY, type Interest } from '@/lib/contact';
import { PILOT_CONTACT } from '@/lib/product-links';

/** The single pilot / contact form. Posts to /api/v1/contact, which emails the founder. */
export function ContactForm({ initialInterest = 'Not sure yet' }: { initialInterest?: Interest }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [interest, setInterest] = useState<Interest>(initialInterest);
  const waitlist = interest === WAITLIST_ONLY;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('sending'); setError('');
    const data: Record<string, FormDataEntryValue> = Object.fromEntries(new FormData(e.currentTarget).entries());
    const body = waitlist
      ? { email: data.email, name: data.name || '', company: data.company || '', role: data.role || '', website: data.website || '' }
      : data;
    try {
      const res = await fetch(waitlist ? '/api/v1/waitlist' : '/api/v1/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error || `Something went wrong. Please email ${PILOT_CONTACT.email}.`); setState('error'); return; }
      setState('sent');
    } catch {
      setError(`We could not reach our server. Please email ${PILOT_CONTACT.email}.`); setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="cf cf--sent" role="status">
        <span className="cf__tick"><Check size={22} strokeWidth={2} /></span>
        <h3>{waitlist ? 'We have your pilot request.' : 'Thank you. We have your message.'}</h3>
        <p>{waitlist ? `${PILOT_CONTACT.name} will reply personally, usually within one working day. No newsletters.` : `${PILOT_CONTACT.name} will reply personally, usually within one working day.`}</p>
      </div>
    );
  }
  return (
    <form className="cf" onSubmit={submit} noValidate={false}>
      <div className="cf__row">
        <label><span className="cf__lbl">Your name{waitlist && <> <span className="cf__opt">optional</span></>}</span><input name="name" required={!waitlist} maxLength={120} autoComplete="name" /></label>
        <label><span className="cf__lbl">Work email</span><input name="email" type="email" required maxLength={200} autoComplete="email" placeholder="name@company.com" /></label>
      </div>
      <div className="cf__row">
        <label><span className="cf__lbl">Company{waitlist && <> <span className="cf__opt">optional</span></>}</span><input name="company" required={!waitlist} maxLength={160} autoComplete="organization" /></label>
        <label><span className="cf__lbl">Role <span className="cf__opt">optional</span></span><input name="role" maxLength={120} autoComplete="organization-title" placeholder="CISO, platform lead, founder…" /></label>
      </div>
      <div className="cf__row">
        <label><span className="cf__lbl">What are you interested in?</span>
          <select name="interest" value={interest} onChange={(e) => setInterest(e.target.value as Interest)}>{INTERESTS.map((i) => <option key={i} value={i}>{i}</option>)}</select>
        </label>
        {!waitlist && <label><span className="cf__lbl">Agents in use <span className="cf__opt">optional</span></span><input name="agents" maxLength={160} placeholder="e.g. Claude Code, 40 developers; 3 support agents" /></label>}
      </div>
      {!waitlist && <label><span className="cf__lbl">Tell us about your agents and what worries you</span>
        <textarea name="message" required minLength={20} maxLength={5000} rows={6}
          placeholder="What do your agents do, which systems can they reach (code, databases, payments, email, SaaS), and what would you most like a pilot to prove?" />
      </label>}
      <label className="cf__hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {state === 'error' && <p className="cf__error" role="alert">{error}</p>}
      <div className="cf__foot">
        <button type="submit" className="sbtn sbtn--primary" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : <>{waitlist ? 'Request a pilot' : 'Send'} <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></>}
        </button>
        <p>{waitlist ? 'Only your email is needed. We never share your details.' : <>Goes straight to {PILOT_CONTACT.name}, {PILOT_CONTACT.role}. We never share your details.</>}</p>
      </div>
    </form>
  );
}
