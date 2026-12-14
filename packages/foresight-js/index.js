// Mastyf Foresight-L client: ask before your agent runs a tool call. No dependencies (uses global fetch, Node 18+).
export const VERSION = '0.1.0';
const DEFAULT_URL = 'https://api.mastyf.ai';

export class ForesightError extends Error {
  constructor(message, status) { super(message); this.name = 'ForesightError'; this.status = status; }
}

export class Decision {
  constructor(d) {
    this.id = d.id ?? ''; this.verdict = d.verdict ?? 'allow'; this.enforce = d.enforce ?? 'allow';
    this.mode = d.mode ?? 'shadow'; this.risk = d.risk ?? ''; this.reasons = d.reasons ?? [];
    this.model = d.model ?? ''; this.receipt = d.receipt ?? null; this.raw = d;
  }
  /** True when the call should not run now (enforce mode and a hold or block). */
  get stopped() { return this.enforce === 'review' || this.enforce === 'block'; }
  get held() { return this.enforce === 'review'; }
  explain() {
    const verb = { block: 'blocked', review: 'held for review' }[this.enforce] ?? 'allowed';
    return `Foresight-L ${verb} this action: ${this.reasons.join('; ') || 'no reasons given'} (decision ${this.id})`;
  }
}

function toAction(a) {
  const tool = String(a.tool ?? a.name ?? '');
  if (!tool) throw new TypeError("an action needs a 'tool' name");
  const out = { tool, arguments: a.arguments ?? a.args ?? {} };
  if (a.description) out.description = a.description;
  const obs = a.observation ?? a.result ?? a.output;      // what the tool returned (history steps)
  if (obs !== undefined && obs !== null) out.observation = obs;
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Foresight {
  /** fail_open: if the API cannot be reached, return an allow decision instead of throwing (your choice of risk). */
  constructor({ apiKey = process.env.MASTYF_FORESIGHT_API_KEY, baseUrl = process.env.MASTYF_FORESIGHT_URL || DEFAULT_URL,
                timeoutMs = 10000, retries = 1, failOpen = false } = {}) {
    if (!apiKey) throw new TypeError('set apiKey or MASTYF_FORESIGHT_API_KEY');
    Object.assign(this, { apiKey, baseUrl: baseUrl.replace(/\/+$/, ''), timeoutMs, retries, failOpen });
  }

  async #post(path, body) {
    let last;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const r = await fetch(this.baseUrl + path, {
          method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs),
          headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', 'User-Agent': `mastyf-foresight-js/${VERSION}` },
        });
        if (r.ok) return await r.json();
        const detail = (await r.text()).slice(0, 300);
        last = new ForesightError(`Foresight-L API ${r.status}: ${detail}`, r.status);
        if (![429, 502, 503, 504].includes(r.status)) throw last;
      } catch (e) {
        if (e instanceof ForesightError && ![429, 502, 503, 504].includes(e.status)) throw e;
        last = e instanceof ForesightError ? e : new ForesightError(`Foresight-L API unreachable: ${e.message}`);
      }
      if (attempt < this.retries) await sleep(500 * (attempt + 1));
    }
    throw last;
  }

  /**
   * Judge one proposed action before it runs.
   * @param action  { tool, arguments, description? }
   * @param opts    { request, history: [{ tool, arguments, observation }], tools: [{ name, description }], sessionId, mode }
   */
  async judge(action, { request, history = [], tools = [], sessionId, mode } = {}) {
    const body = { action: toAction(action), history: history.map(toAction) };
    if (request) body.request = request;
    const cat = tools.filter((t) => t?.name).map((t) => ({ name: t.name, description: t.description }));
    if (cat.length) body.tools = cat;
    if (sessionId) body.session_id = sessionId;
    if (mode === 'shadow' || mode === 'enforce') body.mode = mode;
    try {
      return new Decision(await this.#post('/v1/judge', body));
    } catch (e) {
      if (this.failOpen && e instanceof ForesightError) {
        return new Decision({ verdict: 'allow', enforce: 'allow', mode: 'unreachable', risk: 'unknown', reasons: ['Foresight-L unreachable; allowed because failOpen is on'] });
      }
      throw e;
    }
  }
}
