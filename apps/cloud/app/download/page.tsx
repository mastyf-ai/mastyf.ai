import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { GatedDownloadBox } from '@/components/download/GatedDownloadBox';
import { issuedLicenseSummary } from '@/lib/billing/license-keys';
import {
  SHIELD_PLATFORM_ORDER,
  SHIELD_PLATFORMS,
  SHIELD_VERSION,
  shieldPlatformAvailable,
  type ShieldPlatform,
} from '@/lib/billing/shield-builds';
import { cloudDbAvailable } from '@/lib/db';
import { CONTACT_EMAIL } from '@/lib/product-links';
import { GITHUB_REPO_URL } from '@/lib/github-links';
import { MARKETPLACES } from '@/lib/marketplaces';
import { safeAuth } from '@/lib/safe-auth';
import { Ambient } from '@/components/site/Ambient';

const CHECKOUT_URL = '/pricing';

const AVAILABLE_PLATFORMS = SHIELD_PLATFORM_ORDER.filter(shieldPlatformAvailable);
const AVAILABLE_NAMES = AVAILABLE_PLATFORMS.map((id) => SHIELD_PLATFORMS[id].name);

/** Whether the signed-in visitor's plan covers Shield. Any failure reads as no, which only hides buttons. */
async function hasShieldPlan(email: string | null | undefined): Promise<boolean> {
  if (!email || !cloudDbAvailable()) return false;
  try {
    return (await issuedLicenseSummary(email))?.active ?? false;
  } catch {
    return false;
  }
}

function platformsLabel(): string {
  const soon = SHIELD_PLATFORM_ORDER.filter((id) => !shieldPlatformAvailable(id)).map((id) => SHIELD_PLATFORMS[id].name);
  return soon.length ? `${AVAILABLE_NAMES.join(', ')} (${soon.join(' and ')} soon)` : AVAILABLE_NAMES.join(', ');
}

export const metadata = {
  title: 'Download Mastyf Shield — Mastyf',
  description:
    `Download Mastyf Shield for ${AVAILABLE_NAMES.join(', ')}: a desktop app that checks every tool call Claude Desktop, Cursor, and other local agents make before it runs.`,
};

const INSTALL_STEP: Record<ShieldPlatform, ReactNode> = {
  windows: (
    <>
      Windows: run the <code>.exe</code>.
    </>
  ),
  mac: (
    <>
      macOS: drag the <code>.dmg</code> to Applications.
    </>
  ),
  linux: (
    <>
      Linux: run the <code>.AppImage</code> or install the <code>.deb</code>.
    </>
  ),
};

const STEPS = [
  {
    title: 'Get a license key',
    body: (
      <>
        Buy Developer Pro on the <Link href="/pricing">pricing page</Link>.
        The key appears right after payment and stays on your dashboard.
      </>
    ),
  },
  {
    title: 'Install',
    body: (
      <>
        {AVAILABLE_PLATFORMS.map((id) => (
          <span key={id}>{INSTALL_STEP[id]} </span>
        ))}
      </>
    ),
  },
  {
    title: 'Activate',
    body: <>Paste the key into the first-launch window. Shield starts checking MCP tool calls right away.</>,
  },
];

const REQUIREMENTS = [
  { os: 'macOS', need: '12 Monterey or newer. Universal build for Apple Silicon (arm64) and Intel (x86_64).' },
  { os: 'Windows', need: 'Windows 10 (build 19041+) or Windows 11, x64 or ARM64.' },
  { os: 'Linux', need: 'glibc 2.28+: Ubuntu 20.04+, Debian 11+, Fedora 34+, Arch.' },
  { os: 'Works with', need: 'Claude Desktop, Cursor, Windsurf, VS Code, and any Model Context Protocol client.' },
].filter((row) => row.os === 'Works with' || AVAILABLE_NAMES.includes(row.os));

export default async function DownloadPage() {
  const session = await safeAuth();
  const entitled = await hasShieldPlan(session?.user?.email);

  return (
    <>
      <SiteNav session={!!session} overlay />
      <PageHero media="page-download" size="compact" kicker="Mastyf Shield · desktop app" title="Download Mastyf Shield" lead="A desktop app that sits between your local agents and their tools. Every tool call Claude Desktop, Cursor or Windsurf makes is checked against your policy before it runs." />
      <main className="page-main">
        <header className="page-head page-head--split s-amb">
          <Ambient media="amb-typing" strength="soft" />
          <div>
            <dl className="facts">
              <div>
                <dt>Version</dt>
                <dd>{SHIELD_VERSION}</dd>
              </div>
              <div>
                <dt>Platforms</dt>
                <dd>{platformsLabel()}</dd>
              </div>
              <div>
                <dt>Checks</dt>
                <dd>Rules on your device, Protocol X hosted</dd>
              </div>
            </dl>
          </div>

          <GatedDownloadBox entitled={entitled} signedIn={!!session} checkoutUrl={CHECKOUT_URL} />
        </header>

        <section className="section s-amb" aria-labelledby="setup-title">
          <Ambient media="amb-office" strength="soft" />
          <h2 id="setup-title" className="section__title">
            Set up in three steps
          </h2>
          <ol className="step-row">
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
        </section>

        <section className="section s-amb" aria-labelledby="requirements-title">
          <Ambient media="amb-code" strength="soft" />
          <div className="dl-more">
            <div>
              <h2 id="requirements-title" className="section__title">
                Requirements
              </h2>
              <div className="table-scroll">
                <table className="data-table">
                  <tbody>
                    {REQUIREMENTS.map((row) => (
                      <tr key={row.os}>
                        <th scope="row">{row.os}</th>
                        <td>{row.need}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h2 className="section__title">Other ways to run Mastyf</h2>
              <ul className="dl-alt">
                <li>
                  <span>
                    <strong>Open source CLI.</strong> The Gateway, policy engine and Swarm fixtures are free under
                    AGPL-3.0, no Shield license needed.
                  </span>
                  <span className="dl-alt__links">
                    <Link href="/developers" className="link-icon">
                      Developer quickstart
                      <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                    <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="link-icon">
                      GitHub
                      <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </span>
                </li>
                <li>
                  <span>
                    <strong>Where Mastyf is listed.</strong> The editor extensions lead to Shield; the libraries
                    are free.
                  </span>
                  <span className="dl-alt__links">
                    {MARKETPLACES.map((m) => (
                      <a
                        key={m.name}
                        href={m.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-icon"
                        title={m.what}
                      >
                        {m.name}
                        <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    ))}
                  </span>
                </li>
                <li>
                  <span>
                    <strong>A whole fleet.</strong> Kubernetes sidecars and managed distribution for teams.
                  </span>
                  <span className="dl-alt__links">
                    <Link href="/pilot" className="link-icon">
                      30-day pilot
                      <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                    <a href={`mailto:${CONTACT_EMAIL}`} className="link-icon">
                      {CONTACT_EMAIL}
                    </a>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
