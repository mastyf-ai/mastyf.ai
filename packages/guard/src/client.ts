/** HTTP client for a Mastyf check service (the free service on this machine, or one you run). */
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { MastyfRefusedError, MastyfUnavailableError, parseVerdict, type Verdict } from './verdict.js';

const DEFAULT_SERVICE_LIMIT = 2 * 1024 * 1024; // what a check service accepts unless it says otherwise

/**
 * One request with node:http(s), never global fetch: on Windows, Node 24 aborts with "Assertion failed:
 * !(handle->flags & UV_HANDLE_CLOSING)" when a program that made several fetch requests calls
 * process.exit(), and node:http doesn't. Redirects are never followed. The whole exchange, body
 * included, must finish within timeoutMs, or it fails with an error named "TimeoutError".
 */
function send(
  url: string,
  init: { method: 'GET' | 'POST'; headers?: Record<string, string | number>; body?: Buffer; timeoutMs: number },
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = (target.protocol === 'https:' ? httpsRequest : httpRequest)(target, { method: init.method, headers: init.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        clearTimeout(timer);
        resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') });
      });
      res.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    const timer = setTimeout(() => {
      const err = new Error('the check service took too long');
      err.name = 'TimeoutError';
      req.destroy(err);
    }, init.timeoutMs);
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end(init.body);
  });
}

export interface Where {
  server: string;
  session: string;
  /** The agent's name, for Shield's dashboard. */
  agent?: string;
}

const named = (where: Where): { agent?: string } => (where.agent ? { agent: where.agent } : {});

export class CheckClient {
  readonly url: string;

  constructor(
    url: string,
    private readonly token: string,
    private readonly timeoutMs = 10_000,
    private maxBodyBytes?: number,
  ) {
    // No regex: /\/+$/ backtracks quadratically on an address with many slashes.
    let end = url.length;
    while (end > 0 && url.charCodeAt(end - 1) === 47 /* "/" */) end--;
    this.url = url.slice(0, end);
  }

  /** Use the request size limit the service reported (from /v1/health). */
  limitBody(maxBodyBytes: unknown): void {
    if (typeof maxBodyBytes === 'number' && Number.isInteger(maxBodyBytes) && maxBodyBytes > 0) this.maxBodyBytes = maxBodyBytes;
  }

  checkCall(tool: string, args: Record<string, unknown>, where: Where): Promise<Verdict> {
    return this.verdict('/v1/check/call', { tool, arguments: args, server: where.server, session: where.session, ...named(where) });
  }

  checkResult(tool: string, result: unknown, where: Where & { arguments?: Record<string, unknown> }): Promise<Verdict> {
    const body: Record<string, unknown> = { tool, result, server: where.server, session: where.session, ...named(where) };
    if (where.arguments !== undefined) body['arguments'] = where.arguments;
    return this.verdict('/v1/check/result', body);
  }

  /** Tells the service what a server offers. Returns the verdict when the list is blocked or redacted. */
  async registerTools(server: string, tools: unknown[], opts: { session: string }): Promise<Verdict | null> {
    const v = await this.verdict('/v1/tools', { server, tools, session: opts.session });
    return v.decision === 'allow' ? null : v;
  }

  /**
   * The service's health (no token sent). With a nonce, a service that knows the token adds
   * "proof": the HMAC-SHA256 of the nonce keyed by the token.
   */
  async health(nonce?: string): Promise<Record<string, unknown> | null> {
    try {
      const q = nonce ? `?nonce=${encodeURIComponent(nonce)}` : '';
      const res = await send(`${this.url}/v1/health${q}`, { method: 'GET', timeoutMs: this.timeoutMs });
      if (res.status !== 200) return null;
      const data = JSON.parse(res.text);
      return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private async verdict(path: string, body: Record<string, unknown>): Promise<Verdict> {
    const data = Buffer.from(JSON.stringify(body), 'utf8');
    if (this.maxBodyBytes !== undefined && data.length > this.maxBodyBytes) {
      throw new MastyfRefusedError(`the input is larger than the check service accepts (${data.length} bytes)`);
    }
    let res: { status: number; text: string };
    try {
      res = await send(`${this.url}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': data.length, authorization: `Bearer ${this.token}` },
        body: data,
        timeoutMs: this.timeoutMs,
      });
    } catch (err) {
      if (data.length > DEFAULT_SERVICE_LIMIT) {
        // A service that doesn't report its limit drops an oversize upload mid-way.
        throw new MastyfRefusedError(`the check service at ${this.url} didn't take an input of ${data.length} bytes`);
      }
      // The message never includes the request: it carries the token and the tool's data.
      throw new MastyfUnavailableError(`the check service at ${this.url} didn't answer (${(err as Error)?.name ?? 'error'})`);
    }
    if (res.status === 400 || res.status === 413) {
      throw new MastyfRefusedError(`the check service at ${this.url} refused this input (${res.status})`);
    }
    if (res.status !== 200) {
      throw new MastyfUnavailableError(`the check service at ${this.url} answered ${res.status}`);
    }
    try {
      return parseVerdict(JSON.parse(res.text));
    } catch {
      throw new MastyfUnavailableError(`the check service at ${this.url} sent an answer that isn't a verdict`);
    }
  }
}
