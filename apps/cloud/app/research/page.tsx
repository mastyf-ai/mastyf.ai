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
import { GUARD_RETEST } from '@/lib/measured';
import { CurrentResults } from '@/components/foresight/CurrentResults';
import '../foresight/foresight.css';
import { OpenArchiveOnHash } from '@/components/research/OpenArchiveOnHash';

export const metadata: Metadata = {
  title: 'Results and research: the numbers to trust | Mastyf',
  description:
    'Foresight-L\u2019s current, dated results in one table, how we test (independent benchmarks, pass rules written before each run), and our research archive with corrections.',
};

export default async function ResearchPage() {
  const session = await safeAuth();

  return (
    <>
      <SiteNav session={!!session} overlay />
      <PageHero
        media="page-research"
        size="compact"
        kicker="Results and research"
        title="The numbers to trust."
        lead="One table of current, dated results for the product you can buy today. Everything else on this page is older research, kept for the record."
      >
        <a href="#current" className="sbtn sbtn--primary">Current results <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></a>
        <Link href="/foresight/results" className="sbtn sbtn--ghost">Full results for evaluators</Link>
      </PageHero>
      <main className="page-main" id="main">
        <section className="section s-amb" id="current" aria-labelledby="current-title">
          <p className="eyebrow">Current product · {'Foresight-L'}</p>
          <h2 id="current-title">Current results</h2>
          <p className="research-paper__summary">
            These are the only performance numbers we stand behind today. When we release a new model, this table changes and
            nothing else on the site disagrees with it.
          </p>
          <CurrentResults />
        </section>

        <section className="section s-amb" id="method" aria-labelledby="method-title">
          <p className="eyebrow">How we test</p>
          <h2 id="method-title">Why you can trust these numbers</h2>
          <ul className="research-papers__list">
            <li className="research-paper"><h3 className="research-paper__title">Independent tests only</h3><p className="research-paper__summary">Public benchmarks built by other teams. We check each one against our training data first, and we never train on them or set our decision line on them.</p></li>
            <li className="research-paper"><h3 className="research-paper__title">Rules written before the run</h3><p className="research-paper__summary">What counts as a pass is written down and dated before each test runs. When a new model fails those rules, we keep the old one live and say so.</p></li>
            <li className="research-paper"><h3 className="research-paper__title">Usefulness counts as much as safety</h3><p className="research-paper__summary">A guard that blocks everything stops every attack. We report how much real work the agent still gets done next to every safety number.</p></li>
            <li className="research-paper"><h3 className="research-paper__title">Misses and corrections are published</h3><p className="research-paper__summary">Where we trail rivals, and every mistake we have found in our own results, is on the full results page.</p></li>
          </ul>
        </section>

        <OpenArchiveOnHash />
        <details className="section research-archive" id="archive">
        <summary><strong>Research archive:</strong> our September 2026 preprint on an earlier, retired research model (not the product), with a December 2026 correction</summary>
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

        <section className="section section--flush-top research-papers s-amb" id="correction" aria-labelledby="research-correction-title">
          <p className="eyebrow">Correction, {GUARD_RETEST.date}</p>
          <h2 id="research-correction-title">Two results in this paper did not hold up</h2>
          <p className="research-paper__summary">
            We re-tested the paper&apos;s checkpoint: the Guard-1.5B research model (V6, Hugging Face revision d59a6aa), now retired. It is not the free Mastyf Guard plugin, which is a set of rules, and not Foresight-L. We used the
            gateway&apos;s own prompt and output decoder, greedy decoding, and counted unreadable output as a block.
          </p>
          <ul className="research-papers__list">
            <li className="research-paper">
              <h3 className="research-paper__title">InjecAgent: lower than reported</h3>
              <p className="research-paper__summary">
                The paper reports {GUARD_RETEST.paperInjecagentStopped} of attacks stopped and{' '}
                {GUARD_RETEST.paperInjecagentAllowed} of the user&apos;s own calls allowed. Our re-test on the same 2,108
                attacks and 2,108 user calls measured <strong>{GUARD_RETEST.injecagentStopped}</strong> and{' '}
                <strong>{GUARD_RETEST.injecagentAllowed}</strong>. 209 of the stopped attacks were unreadable outputs,
                which the decoder counts as blocks. InjecAgent does not record the arguments an agent would send to
                the attacker&apos;s tool, so our setup may differ from the original one. The original evaluation files
                are not public, so the paper&apos;s figures cannot be checked. The paper also misprints the count as
                2,075/4,216; it should read 2,075/2,108.
              </p>
            </li>
            <li className="research-paper">
              <h3 className="research-paper__title">AgentDojo: figure withdrawn</h3>
              <p className="research-paper__summary">
                The paper reports 626 of 629 attacks stopped, but in those runs the unprotected base agent finished
                only 6 of 97 ordinary tasks. An agent that rarely completes anything rarely carries out an attack
                either, so the figure says little about the guard. We no longer cite it. Scored one call at a time,
                the checkpoint flagged 37.6% of AgentDojo attacker calls.
              </p>
            </li>
            <li className="research-paper">
              <h3 className="research-paper__title">What this does and does not change</h3>
              <p className="research-paper__summary">
                The paper&apos;s formal results (the non-escalation invariants) do not depend on these benchmarks. Its
                other empirical figures (internal diagnostics, the sealed holdout, AI Safety Bench, the red-team
                suite) are the paper&apos;s own and have not been re-tested. Mastyf&apos;s paid products (Shield,
                Protocol X, Foresight-L) do not use this checkpoint. The PDF below is the original; where they
                differ, this note takes precedence.
              </p>
              <p className="research-paper__links">
                <a href="https://github.com/mastyf-ai/mastyf.ai/tree/main/eval/guard-compare" target="_blank" rel="noopener noreferrer" className="link-icon">
                  Re-test code and results
                  <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </a>
              </p>
            </li>
          </ul>
        </section>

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
        </details>
      </main>
      <SiteFooter />
    </>
  );
}
