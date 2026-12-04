export type ProbeSeverity = 'critical' | 'high' | 'medium' | 'low';

export type ProbeFindingCategory =
  | 'secret-leak'
  | 'dangerous-exec'
  | 'suspicious-egress'
  | 'install-script'
  | 'obfuscation';

export type ProbeFinding = {
  id: string;
  category: ProbeFindingCategory;
  severity: ProbeSeverity;
  title: string;
  file: string;
  line: number;
  evidence: string;
  plainEnglish: string;
  /** Stable id used by disputes and release diffs: `${id}:${file}:${line}`. */
  key?: string;
  triage?: { status: 'confirmed-pattern' | 'expected-capability' | 'likely-false-positive'; reason: string };
};

export type ProbeResult = {
  status: 'ok' | 'unable';
  reason?: string;
  packageName: string;
  version: string;
  filesScanned: number;
  bytesScanned: number;
  durationMs: number;
  findings: ProbeFinding[];
  counts: { critical: number; high: number; medium: number; low: number };
  confirmedCount?: number;
};

export type ProbeArtifact = {
  url: string;
  kind: 'tgz' | 'zip';
  strip?: RegExp;
  include?: RegExp | ((path: string) => boolean);
  headers?: Record<string, string>;
};

export function probePackage(packageName: string, version?: string): Promise<ProbeResult>;
export function behavioralScoreFromProbe(probe: ProbeResult | null | undefined, excludedKeys?: string[]): number | null;
export function probeArtifacts(input: { packageName: string; version: string; artifacts: ProbeArtifact[]; maxBytes?: number }): Promise<ProbeResult>;
export function parseZip(buffer: Buffer): Array<{ path: string; content: Buffer }>;
export function extractArtifact(buffer: Buffer, kind: 'tgz' | 'zip'): Promise<Array<{ path: string; content: Buffer }>>;
export function triageFinding(f: Partial<ProbeFinding>): NonNullable<ProbeFinding['triage']>;
export function findingKey(f: Partial<ProbeFinding>): string;
