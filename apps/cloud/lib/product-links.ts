/**
 * Public product naming — mastyf.ai security platform.
 */

export const SITE_NAME = 'mastyf.ai';
/** Public Postman collection for the Foresight-L API. */
export const FORESIGHT_POSTMAN_URL = 'https://www.postman.com/mastyf-support-4506682/mastyf/collection/bofr8ks/mastyf-foresight-l-api';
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
export { GUARD_MODEL_URL as HF_MODEL_URL, GUARD_MODEL_REPO as HF_MODEL_ID } from './guard-model';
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
    title: 'Capability-Mediated Perimeters for Secure AI Agent Tool Execution',
    date: 'September 2026',
    summary:
      'Conditional non-escalation invariants for an externally enforced execution perimeter, and an empirical evaluation against indirect prompt injection. The paper in the reader above; read the December 2026 correction note first.',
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

