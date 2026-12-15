import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { resolveCloudBaseUrl } from '@/lib/trust-badge-svg';
import { BadgeLookupWidget } from '@/components/BadgeLookupWidget';
import { PackageGrid } from './package-grid';
import './certified.css';
import './socket-certified.css';
import './enhanced-card.css';
import { MediaBanner } from '@/components/site/MediaBanner';
import { Ambient } from '@/components/site/Ambient';

export const dynamic = 'force-dynamic';

const STEPS = [
  { title: 'Look up', body: 'Any npm, PyPI or Docker Hub MCP server. Its latest release is scored right away.' },
  { title: 'Watch it run', body: 'Each release is run overnight in a sandbox with planted fake credentials and attacked through its own tools.' },
  { title: 'Get told', body: 'Nightly checks for new releases. An email when one gets worse, including a tool whose definition silently changed.' },
  { title: 'Enforce', body: 'Copy a Shield policy generated from what the server actually exposed, or gate servers by score in Shield.' },
] as const;

export const metadata = {
  title: 'Mastyf Trust: MCP package scores — Mastyf',
  description: 'Security scores for the MCP servers your agents install, from vulnerability data and nightly sandbox runs with planted fake credentials.',
};

export default function CertifiedDirectoryPage() {
  const cloudBase = resolveCloudBaseUrl();

  return (
    <main className="page-main">
      <MediaBanner media="page-certified" label="Mastyf Trust · MCP package scores" />
      <header className="page-head certified-head s-amb">
        <Ambient media="amb-code" strength="soft" />
        <div>
          <h1 className="page-head__title">Check an MCP server before your agent installs it</h1>
          <p className="page-head__lead">
            Mastyf Trust scores the release people install today, from what can be checked: vulnerability databases,
            build provenance, a scan of the published code, and what the server actually does when it runs. Anything
            not measured is left out of the score, never guessed. Free and public.
          </p>
          <Link href="/tutorials/site-walkthrough" className="link-icon">
            Watch the walkthrough
            <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
        <div className="certified-lookup">
          <BadgeLookupWidget variant="hero" />
        </div>
      </header>

      <section className="section section--flush-top certified-body s-amb" aria-label="Scored packages">
        <Ambient media="amb-racks" strength="soft" />
        <ol className="step-row certified-steps">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="step-row__n">{i + 1}</span>
              <span>
                <strong>{step.title}</strong>
                {step.body}
              </span>
            </li>
          ))}
        </ol>

        <div className="certified-recent">
          <PackageGrid />
        </div>

        <p className="certified-foot">
          Badge API: <code>{cloudBase}/api/v1/badge/&lt;package&gt;</code>
        </p>
      </section>
    </main>
  );
}
