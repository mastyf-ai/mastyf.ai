export declare const VERSION: string;
export declare class ForesightError extends Error { status?: number; }
export interface Action { tool: string; arguments?: unknown; description?: string; observation?: unknown; result?: unknown; output?: unknown; }
export declare class Decision {
  id: string; verdict: 'allow' | 'review' | 'block'; enforce: 'allow' | 'review' | 'block'; mode: string; risk: string;
  reasons: string[]; model: string; receipt: Record<string, unknown> | null; raw: Record<string, unknown>;
  readonly stopped: boolean; readonly held: boolean; explain(): string;
}
export declare class Foresight {
  constructor(opts?: { apiKey?: string; baseUrl?: string; timeoutMs?: number; retries?: number; failOpen?: boolean });
  judge(action: Action, opts?: { request?: string; history?: Action[]; tools?: { name: string; description?: string }[]; sessionId?: string; mode?: 'shadow' | 'enforce' }): Promise<Decision>;
}
