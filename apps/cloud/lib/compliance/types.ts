// GENERATED from src/growth/compliance/types.ts by scripts/sync-compliance.mjs. Edit the source, then re-run.
/**
 * The evidence a compliance pack is built from. Shared by the CLI (one machine) and the mastyf.ai
 * dashboard (a whole workspace); no imports, so the cloud can use an identical copy.
 */

export interface BlockedAction {
  at: string;
  server: string;
  tool: string;
  rule: string | null;
}

export interface ClockEvidence {
  checked: boolean;
  offsetMs: number | null;
  answered: string[];
  configured: string[];
  usesNicNpl: boolean;
}

export interface LocationEvidence {
  storedAt: 'this machine' | 'mastyf.ai workspace';
  region: string | null;
  timezone: string;
  inIndia: boolean | null;
  basis: string;
}

export interface ComplianceEvidence {
  generatedAt: string;
  scope: { kind: 'machine' | 'workspace'; label: string; machines: number };
  log: {
    available: boolean;
    total: number;
    blocked: number;
    flagged: number;
    oldest: string | null;
    newest: string | null;
    spanDays: number;
  };
  /** How long the decision log is kept, in days. */
  retentionDays: number;
  policy: { path: string | null; rules: number; blockingRules: number; reviewRules: number };
  humanReview: { flagged: number; reviewRulesConfigured: boolean };
  /** encryptedAtRest null: not known (a hosted database whose encryption Mastyf can't confirm). */
  redaction: { secretsRedacted: true; encryptedAtRest: boolean | null };
  receipts: {
    /** Signed, chained receipts, verified against the signer's public key. */
    signed: { source: string; present: boolean; receipts: number; chains: number; valid: boolean; error?: string };
    /** Shield's hash-chained execution ledger (~/.mastyf/receipts.jsonl), verified. */
    shield: { present: boolean; entries: number; valid: boolean; error?: string };
  };
  inventory: { servers: number; protected: number; published: number };
  /** Blocked calls in the last 30 days, newest first: candidates to triage for reportable incidents. */
  recentBlocks: BlockedAction[];
  /** null for a workspace pack: clocks are per machine. */
  clock: ClockEvidence | null;
  location: LocationEvidence;
}

/** The Mastyf mark as data URIs (dark lines for light pages, light lines for dark). */
export interface BrandMarks {
  dark: string;
  light: string;
}
