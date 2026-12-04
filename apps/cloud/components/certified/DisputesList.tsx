import type { PublicDispute } from '@/lib/certified-store';

const STATUS: Record<PublicDispute['status'], string> = {
  open: 'Awaiting review',
  upheld: 'Upheld: removed from the score',
  rejected: 'Reviewed: finding stands',
};

export function DisputesList({ disputes }: { disputes: PublicDispute[] }) {
  if (!disputes.length) return null;
  return (
    <ul className="disputes-list">
      {disputes.map((d) => (
        <li key={d.id} className={`dispute dispute-${d.status}`}>
          <div className="dispute-head">
            <strong>{d.findingTitle}</strong>
            <span>{STATUS[d.status]}</span>
          </div>
          <p>&ldquo;{d.reason}&rdquo;</p>
          <p className="certified-meta">
            {d.maintainerVerified ? 'From a verified maintainer' : 'From a signed-in user (not a verified maintainer)'} · release {d.version.startsWith('sha256:') ? d.version.slice(7, 19) : d.version} · {d.createdAt.slice(0, 10)}
          </p>
          {d.reviewerNote ? <p className="certified-meta">Reviewer: {d.reviewerNote}</p> : null}
        </li>
      ))}
    </ul>
  );
}
