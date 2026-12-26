/** Shapes the Foresight-L API returns to the console. Only what a tenant already sees: no scores or thresholds. */
export type Verdict = 'allow' | 'review' | 'block';
export type Mode = 'shadow' | 'enforce';

export type ReceiptBody = {
  v: number;
  kind: 'decision' | string;
  id: string;
  chain: string;
  seq: number;
  prev: string;
  ts: string;
  key_id: string;
  tenant?: string;
  session_id?: string | null;
  tool?: string;
  profile?: string;
  input_commitment?: string;
  salt?: string;
  verdict?: Verdict;
  risk?: 'low' | 'medium' | 'high' | 'critical';
  reasons?: string[];
  rules?: string[];
  mode?: Mode;
  enforce?: Verdict;
  model?: string;
  model_sha256?: string;
  policy_sha256?: string;
};
export type Receipt = { body: ReceiptBody; hash: string; sig: string };

/** p50_ms and p99_ms per column are optional: older API versions send only p95. */
export type StatsPoint = { t: number; allow: number; review: number; block: number; p95_ms: number | null; p50_ms?: number | null; p99_ms?: number | null };
export type Stats = {
  hours: number;
  step_s: number;
  now: number;
  total: number;
  by_verdict: Record<Verdict, number>;
  by_mode: Record<Mode, number>;
  latency_ms: { p50: number | null; p95: number | null; p99: number | null };
  series: StatsPoint[];
};

export type Condition = { arg: string } & (
  | { gt: number }
  | { lt: number }
  | { eq: string | number | boolean | null }
  | { in: Array<string | number | boolean> }
  | { matches: string }
  | { not_matches: string }
  | { seen: 'request' | 'lookup' | 'session' }
);
export type Rule = { name: string; tool: string; when?: Condition[]; effect: Verdict; reason?: string; override?: boolean };
export type Policy = {
  profile: 'mcp' | 'api' | 'system';
  mode: Mode;
  risk_appetite: 'strict' | 'balanced' | 'permissive';
  store_payloads: boolean;
  rules: Rule[];
  /** Money calls the user asked for, up to this amount, are held for a person instead of blocked. null: off. */
  money?: { review_limit: number | null };
};
export type PolicyView = { policy: Policy; policy_sha256: string; plan: string };
export type Label = { decision_id: string; label: 'harmful' | 'safe'; ts: number; note: string | null };
export type PublicKey = { key_id: string; alg: 'Ed25519'; public_key_pem: string; public_key_b64: string };

export type JudgeResult = {
  id: string;
  verdict: Verdict;
  risk: string;
  reasons: string[];
  rules?: string[];
  mode: Mode;
  enforce: Verdict;
  latency_ms: number;
  model: string;
  usage?: { used: number; quota: number };
  receipt?: Receipt;
};
