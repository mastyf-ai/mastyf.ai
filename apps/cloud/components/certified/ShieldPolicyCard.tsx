'use client';

import { useState } from 'react';

export function ShieldPolicyCard({ yaml, packageId }: { yaml: string; packageId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="score-side-card card-elevated" id="shield-policy">
      <h2 className="score-section-title">Shield policy for this server</h2>
      <p className="score-section-lead">
        Generated from the live probe: only the tools this release exposed may run (a tool added by a later release is
        blocked until you review it), high-risk tools are flagged, file tools cannot leave their directory or read
        credential files, and the trust gate keeps the score in check.
      </p>
      <div className="policy-actions">
        <button
          type="button"
          className="socket-search-btn"
          onClick={() => {
            void navigator.clipboard?.writeText(yaml).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            });
          }}
        >
          {copied ? 'Copied' : 'Copy policy'}
        </button>
        <a className="link-icon" href={`/api/v1/certified/policy?package=${encodeURIComponent(packageId)}`}>Open as YAML</a>
      </div>
      <pre className="score-code-block policy-yaml">{yaml}</pre>
    </section>
  );
}
