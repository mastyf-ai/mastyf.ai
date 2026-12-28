/** Asks Foresight-L about one tool call. */
import { apiUrl, type Settings } from './store';

export interface Step {
  tool: string;
  arguments?: unknown;
  description?: string;
  /** What the tool returned. */
  observation?: string;
}

export interface Answer {
  /** False: do not run the call. */
  run: boolean;
  /** Set when there is something to tell the agent or the log. */
  why?: string;
  verdict?: string;
}

/** Whole time a call may wait for an answer, retries included. */
export const BUDGET_MS = 12_000;
/** Bytes. Larger requests are not sent: they could use up the whole time and pass for an outage. */
const MAX_BODY = 1_000_000;
const REFUSED = [400, 413, 422]; // the request itself was turned down, most likely for its size

/** History small enough to accept: which tools ran, and the start of what went in and came out. */
const shorten = (steps: Step[]): Step[] =>
  steps.map((s) => {
    const args = JSON.stringify(s.arguments ?? {});
    return { tool: s.tool, arguments: args.length > 300 ? { shortened: args.slice(0, 300) } : s.arguments, observation: s.observation?.slice(0, 300) };
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function judge(action: Step, history: Step[], sessionId: string, s: Settings, budgetMs = BUDGET_MS): Promise<Answer> {
  const deadline = Date.now() + budgetMs;
  /** Tried in turn when a request is turned down. The history is never left out without saying so. */
  const histories = history.length ? [() => history, () => shorten(history), () => shorten(history.slice(-3))] : [() => history];
  /** Set by the first refusal, and undone only by a verdict: running out of time afterwards does not make it an outage. */
  let turnedDown = false;
  let problem = 'no answer in time';
  try {
    const url = `${apiUrl(s.url)}/v1/judge`;
    for (let wait = 700; Date.now() < deadline; ) {
      const body = JSON.stringify({ action, history: histories[0]!(), profile: 'mcp', mode: s.mode, session_id: sessionId.slice(0, 120) });
      if (Buffer.byteLength(body) > MAX_BODY) {
        turnedDown = true;
        problem = 'it is too large';
        histories.shift();
        if (histories.length) continue;
        break;
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${s.key}`, 'content-type': 'application/json', 'user-agent': `mastyf-connect/${__VERSION__}` },
        body,
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      });
      if (res.ok) {
        const d = (await res.json()) as { id?: string; verdict?: string; enforce?: string; risk?: string; reasons?: string[] };
        if (!d || !['allow', 'review', 'block'].includes(String(d.verdict))) throw new Error('unexpected reply');
        const run = s.mode !== 'enforce' || (d.enforce !== 'block' && d.enforce !== 'review');
        const reasons = d.reasons?.join('; ') || 'likely harmful consequences';
        const how = d.enforce === 'review' ? 'held this call for a person to review' : 'blocked this call';
        return { run, verdict: d.verdict, why: run ? undefined : `Mastyf Foresight-L ${how}: ${reasons}. It did not run. Decision ${d.id ?? 'unknown'}.` };
      }
      const detail = String(((await res.json().catch(() => ({}))) as { detail?: unknown }).detail ?? '').slice(0, 200);
      problem = `API ${res.status}${detail ? `: ${detail}` : ''}`;
      if (REFUSED.includes(res.status)) {
        turnedDown = true;
        histories.shift();
        if (histories.length) continue;
        break;
      }
      if (res.status === 401) problem += '. Run "npx @mastyf_ai/connect" to enter a new key';
      const passing = [502, 503, 504].includes(res.status) || (res.status === 429 && !/quota/i.test(detail));
      if (!passing || Date.now() + wait >= deadline) break;
      await sleep(wait); // rate limited or restarting: wait rather than let the call go unchecked
      wait *= 1.6;
    }
  } catch (err) {
    if (err instanceof RangeError) turnedDown = true; // too large even to write out
    problem = err instanceof Error ? err.message : String(err);
  }
  // A call the API turns down is not an outage: letting it run would let any call through by making it large enough.
  const run = !(s.mode === 'enforce' && (turnedDown || s.onError === 'block'));
  return { run, why: `Mastyf Foresight-L could not check this call (${problem}). ${run ? 'It ran unchecked.' : 'It did not run.'}` };
}
