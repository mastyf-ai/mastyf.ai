/**
 * Public product naming — mastyf.ai security platform.
 */

export const SITE_NAME = 'mastyf.ai';
export const CLOUD_NAME = 'mastyf.ai Cloud';

/** Canonical production URL (www). Set NEXT_PUBLIC_APP_URL in Vercel to match. */
export const PRODUCTION_SITE_URL = 'https://www.mastyf.ai';
export const PRODUCTION_SITE_HOST = 'www.mastyf.ai';
export const PRODUCTION_APEX_HOST = 'mastyf.ai';

/** Kept for backward compatibility with API/library code — not shown in UI */
export const NPM_PRODUCT_NAME = 'mastyf.ai engine';
export const NPM_PACKAGE_NAME = 'mastyf.ai';
export const NPM_PACKAGE_URL = 'https://github.com/mastyf-ai/mastyf.ai';
export const GITHUB_REPO_URL = 'https://github.com/mastyf-ai/mastyf.ai';
export const CLI_NAME = 'mastyf-ai';
export const NPM_INSTALL_CMD = `npm install -g @mcp-guardian/server`;
export const CLI_ONBOARD_CMD = `mastyf-ai onboard --apply`;
export const CLI_START_CMD = `mastyf-ai start`;

/** Research & distribution */
export const HF_MODEL_URL = 'https://huggingface.co/Rudraneel93/mastyf-guard-1.5b';
export const HF_MODEL_ID = 'Rudraneel93/mastyf-guard-1.5b';
/** The newest Zenodo version of the paper (the concept DOI below always resolves to the newest). */
export const ZENODO_URL = 'https://zenodo.org/records/22895043';
export const ZENODO_DOI = '10.5281/zenodo.22895043';
export const ZENODO_CONCEPT_DOI = '10.5281/zenodo.22179415';
export const PAPER_TITLE =
  'Capability-Mediated Perimeters for Secure AI Agent Tool Execution';
export const PAPER_SUBTITLE =
  'Conditional Non-Escalation Invariants and Empirical Evaluation Against Indirect Prompt Injection';
/** The edition the site cites (the newest Zenodo record carries a date, not a version number). */
export const PAPER_VERSION = 'September 2026';
export const SSRN_PAPER_URL = 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7505299';
export const SSRN_ABSTRACT_ID = '7505299';
export const PAPER_PDF_URL = 'https://zenodo.org/api/records/22895043/files/mastyf_guard_1.5B.pdf/content';
/** Same-origin copy of that PDF (byte-identical to the Zenodo file); the research page renders it. */
export const PAPER_LOCAL_PDF_PATH = '/paper/mastyf-guard.pdf';
export const PAPER_BIBTEX = `@misc{das2026capability,
  title={${PAPER_TITLE}: ${PAPER_SUBTITLE}},
  author={Das, Rudraneel},
  publisher={Zenodo},
  note={Preprint, ${PAPER_VERSION}},
  year={2026},
  doi={${ZENODO_DOI}},
  url={https://doi.org/${ZENODO_DOI}}
}`;
export const CONTACT_EMAIL = 'mastyf.support@gmail.com';
export const SHIELD_DOWNLOAD_PATH = '/download';

export const RESEARCH_SQUARE_PAPER_URL = 'https://doi.org/10.21203/rs.3.rs-10889863/v1';

/** The founder's Mastyf papers, newest first; the research page lists them under the reader. */
export interface Paper {
  title: string;
  date: string;
  summary: string;
  links: { label: string; href: string }[];
}

export const PAPERS: Paper[] = [
  {
    title: 'Mastyf Foresight-L: Benchmark Results for Pre-Execution Judgement of AI-Agent Actions',
    date: 'December 2026',
    summary:
      'Technical report. Evaluation of the Foresight-L action model on 5,471 real-agent sessions, applications it had never seen, live systems and blind human labels, against open guard models and a matched 8B model.',
    links: [
      { label: 'Read online', href: '/research#foresight-reader' },
      { label: 'PDF', href: '/paper/foresight-l-benchmarks-v1.0.pdf' },
      { label: 'Zenodo', href: 'https://doi.org/10.5281/zenodo.24770344' },
    ],
  },
  {
    title: 'Capability-Mediated Perimeters for Secure AI Agent Tool Execution',
    date: 'September 2026',
    summary:
      'Conditional non-escalation invariants for an externally enforced execution perimeter, and an empirical evaluation against indirect prompt injection. The paper in the reader above.',
    links: [
      { label: 'Zenodo', href: ZENODO_URL },
      { label: 'Research Square', href: RESEARCH_SQUARE_PAPER_URL },
      { label: 'SSRN', href: SSRN_PAPER_URL },
    ],
  },
];

/** Pilots and sales: one front door for Shield, Foresight-L and Authority. */
export const PILOT_CONTACT = {
  name: 'Rudraneel Das',
  role: 'Founder, Mastyf.ai',
  email: 'rudraneel.das@mastyf.ai',
} as const;
export const PILOT_MAILTO = `mailto:${PILOT_CONTACT.email}?subject=${encodeURIComponent('Mastyf pilot')}`;

/** Foresight-L benchmark report (December 2026), open access on Zenodo. */
export const FORESIGHT_REPORT = {
  title: 'Mastyf Foresight-L: Benchmark Results for Pre-Execution Judgement of AI-Agent Actions',
  date: 'December 2026',
  doi: '10.5281/zenodo.24770344',
  url: 'https://doi.org/10.5281/zenodo.24770344',
  record: 'https://zenodo.org/records/24770344',
  pdf: '/paper/foresight-l-benchmarks-v1.0.pdf',
  /** Page images rendered from that PDF (1400×1980 px, A4) for the on-site reader. */
  pagesDir: '/paper/foresight-l-pages',
  pageCount: 6,
  pageWidth: 1400,
  pageHeight: 1980,
  license: 'CC BY-ND 4.0',
} as const;
