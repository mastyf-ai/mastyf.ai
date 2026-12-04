type Props = {
  tier: 'static' | 'live';
  source?: 'computed' | 'attested';
};

export function ScanTierBadge({ tier, source }: Props) {
  const label =
    source === 'attested'
      ? 'Verified by maintainer'
      : tier === 'live'
        ? 'Live sandbox probe'
        : 'Automatic scan';

  const detail =
    source === 'attested'
      ? 'Score published with signed attestation from a maintainer proxy scan.'
      : tier === 'live'
        ? 'The server was run in a sandbox with planted credentials and attacked; every other check is included too.'
        : 'Registry metadata, vulnerability databases, provenance and a scan of the published code. The live sandbox probe has not run for this release yet.';

  return (
    <span className="scan-tier-badge" title={detail}>
      {label}
    </span>
  );
}
