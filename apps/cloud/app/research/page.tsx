import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BookOpen, Download } from 'lucide-react';
import { Ambient } from '@/components/site/Ambient';
import { SiteNav } from '@/components/SiteNav';
import { SiteFooter } from '@/components/SiteFooter';
import { PageHero } from '@/components/site/PageHero';
import { CiteButton } from '@/components/research/CiteButton';
import { PaperReader } from '@/components/research/PaperReader';
import {
  PAPER_LOCAL_PDF_PATH,
  PAPER_SUBTITLE,
  PAPER_TITLE,
  PAPER_VERSION,
  PAPERS,
  RESEARCH_SQUARE_PAPER_URL,
  SSRN_PAPER_URL,
  ZENODO_DOI,
  ZENODO_URL,
} from '@/lib/product-links';
import { safeAuth } from '@/lib/safe-auth';

export const metadata: Metadata = {
  title: 'Research — Mastyf',
  description:
    'Mastyf research: the Capability-Mediated Perimeters preprint, open access, by Rudraneel Das. Current Foresight-L results are on the Foresight-L page.',
};

export default async function ResearchPage() {
  const session = await safeAuth();

  return (
    <>
      <SiteNav session={!!session} overlay />
      <PageHero
        media="page-research"
        size="compact"
        kicker="Research · open access"
        title="Measured, with the method published."
        lead="Our models and the security layer around them are evaluated in public: benchmark results, formal invariants and limitations, all open access."
      >
        <a href="#paper" className="sbtn sbtn--primary">Capability-Mediated Perimeters <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
        <Link href="/foresight#results" className="sbtn sbtn--ghost">Foresight-L results</Link>
      </PageHero>
      <main className="page-main" id="main">
        <header className="page-head s-amb" id="paper">
          <Ambient media="amb-docs" strength="soft" />
          <p className="eyebrow">Preprint, {PAPER_VERSION}</p>
          <h2 className="page-head__title page-head__title--long">{PAPER_TITLE}</h2>
          <p className="page-head__lead">{PAPER_SUBTITLE}</p>

          <dl className="facts">
            <div>
              <dt>Author</dt>
              <dd>Rudraneel Das</dd>
            </div>
            <div>
              <dt>DOI</dt>
              <dd>
                <a href={`https://doi.org/${ZENODO_DOI}`} target="_blank" rel="noopener noreferrer">
                  {ZENODO_DOI}
                </a>
              </dd>
            </div>
            <div>
              <dt>License</dt>
              <dd>CC BY 4.0, open access</dd>
            </div>
          </dl>

          <div className="page-head__actions">
            <a href={PAPER_LOCAL_PDF_PATH} download className="btn btn-primary">
              <Download size={14} strokeWidth={2} aria-hidden="true" />
              Download PDF
            </a>
            <a href={ZENODO_URL} target="_blank" rel="noopener noreferrer" className="btn">
              Zenodo record
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <a href={SSRN_PAPER_URL} target="_blank" rel="noopener noreferrer" className="btn">
              SSRN
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <a href={RESEARCH_SQUARE_PAPER_URL} target="_blank" rel="noopener noreferrer" className="btn">
              Research Square
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <CiteButton />
          </div>
        </header>

        <section className="section section--flush-top research-reader s-amb" aria-label="Read the paper">
          <Ambient media="amb-ink" strength="soft" />
          <PaperReader />
          <p className="research-reader__more">
            <Link href="/docs/security-model#paper" className="link-icon">
              Theorems, proofs and results, explained in the docs
              <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </p>
        </section>

        <section className="section research-papers s-amb" aria-labelledby="research-papers-title">
          <Ambient media="amb-typing" strength="soft" />
          <h2 id="research-papers-title">Papers</h2>
          <ul className="research-papers__list">
            {PAPERS.map((p) => (
              <li key={p.title} className="research-paper">
                <p className="research-paper__date">{p.date}</p>
                <h3 className="research-paper__title">{p.title}</h3>
                <p className="research-paper__summary">{p.summary}</p>
                <p className="research-paper__links">
                  {p.links.map((l) => (
                    <a
                      key={l.href}
                      href={l.href}
                      {...(l.href.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                      className="link-icon"
                    >
                      {l.label}
                      <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
