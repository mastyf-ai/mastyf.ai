import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { CURRENT } from '@/lib/current-results';

/** The one table of current Foresight-L numbers. `compact` hides the test details (used on product pages). */
export function CurrentResults({ compact = false, showLink = true }: { compact?: boolean; showLink?: boolean }) {
  return (
    <div className="cr">
      <p className="cr__meta">
        <strong>{CURRENT.model}</strong> · released {CURRENT.released} · measured {CURRENT.measured}
      </p>
      <div className="cr__grid">
        {CURRENT.rows.map((r) => (
          <article key={r.what} className="cr__row">
            <span className="cr__what">{r.what}</span>
            <strong className="cr__num">{r.result}</strong>
            <p className="cr__plain">{r.plain}</p>
            {!compact && <p className="cr__test">{r.test}</p>}
          </article>
        ))}
      </div>
      <div className="cr__weak">
        <h3>Where it still falls short</h3>
        <ul>{CURRENT.weakSpots.map((w) => <li key={w}>{w}</li>)}</ul>
      </div>
      {showLink && (
        <p className="cr__more">
          <Link href="/foresight/results" className="slink">Full results, rivals and method <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" /></Link>
        </p>
      )}
    </div>
  );
}
