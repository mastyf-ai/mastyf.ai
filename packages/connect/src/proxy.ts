/**
 * Sits between an agent and one MCP server (newline-delimited JSON-RPC on stdio) and asks Foresight-L before each
 * tools/call. Everything else passes through untouched. Messages are never re-written, so
 * numbers and formatting reach the server exactly as the agent sent them.
 */
import crossSpawn from 'cross-spawn'; // starts .cmd files (npx...) on Windows without a shell
import { randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import type { Readable, Writable } from 'node:stream';
import { judge, type Step } from './judge';
import type { Settings } from './store';

type Message = { id?: string | number | null; method?: string; params?: any; result?: any; error?: any };

export interface ProxyOptions {
  agent: string;
  server: string;
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  /** Read before every call, so a change of mode needs no restart. Null: there are none. */
  settings: () => Settings | 'unreadable' | null;
  input: Readable;
  output: Writable;
  log: (line: string) => void;
  budgetMs?: number;
}

const MAX_STEPS = 12;
const MAX_OBSERVATION = 2_000;
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Calls back with each line. Only a line feed ends one: readline also splits on characters allowed inside a message. */
function onLines(stream: Readable, line: (text: string) => void, end: () => void = () => {}): void {
  const decoder = new StringDecoder('utf8');
  let parts: string[] = [];
  stream.on('data', (chunk: Buffer) => {
    const [first, ...rest] = decoder.write(chunk).split('\n');
    parts.push(first!);
    for (const next of rest) {
      line(parts.join('').replace(/\r$/, ''));
      parts = [next];
    }
  });
  stream.on('end', () => {
    const last = parts.join('') + decoder.end();
    if (last) line(last);
    end();
  });
}

/** The same message, without the characters some servers would take for the end of a line and read as two messages. */
const oneLine = (json: string) => json.replace(/\r/g, ' ').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** JSON.parse reads nesting that JSON.stringify cannot write back, which would make the check itself fail. */
const tooDeep = (v: unknown, level = 0): boolean => Boolean(v) && typeof v === 'object' && (level > 200 || Object.values(v as object).some((x) => tooDeep(x, level + 1)));

/** What the agent will read from a reply, shortened. */
function observed(msg: Message): string {
  if (msg.error) return `error: ${String(msg.error.message ?? '')}`.slice(0, MAX_OBSERVATION);
  const content = msg.result?.content;
  const text = Array.isArray(content) ? content.map((c) => (c?.type === 'text' ? String(c.text) : `[${String(c?.type)}]`)).join('\n') : JSON.stringify(msg.result ?? null);
  return text.slice(0, MAX_OBSERVATION);
}

/** Resolves with the exit code once the server has stopped. */
export function startProxy(o: ProxyOptions): Promise<number> {
  const session = `${o.agent}:${o.server}:${randomUUID().slice(0, 8)}`;
  const child = crossSpawn(o.command, o.args, { stdio: ['pipe', 'pipe', 'inherit'], env: o.env, windowsHide: true });
  const history: Step[] = [];
  const descriptions = new Map<string, string>();
  /** Calls the server is running, and tools/list requests, by id. */
  const waiting = new Map<string, Step | 'list'>();
  const judging = new Set<string>();
  const key = (id: unknown) => JSON.stringify(id); // 1 and "1" are different ids
  let inputEnded = false;
  let last: Settings | null = null;
  const forward = (line: string) => child.stdin!.write(`${oneLine(line)}\n`);
  const reply = (msg: object) => o.output.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);
  const closeIfDone = () => {
    if (!inputEnded || judging.size) return;
    child.stdin!.end();
    setTimeout(() => child.kill(), 2000).unref();
  };

  async function onCall(line: string, msg: Message): Promise<void> {
    const id = key(msg.id);
    const { name, arguments: args } = (msg.params ?? {}) as { name?: unknown; arguments?: unknown };
    if (typeof name !== 'string' || !name || (args !== undefined && !isObject(args))) {
      return void reply({ id: msg.id, error: { code: -32602, message: 'A tool call needs a name, and its arguments must be an object' } });
    }
    if (tooDeep(args)) return void reply({ id: msg.id, error: { code: -32602, message: 'The arguments are nested too deeply to check' } });
    const now = o.settings();
    if (now && now !== 'unreadable') last = now;
    const s = last; // if they cannot be read any more, the last ones still hold
    if (!s) {
      const again = 'Run "npx @mastyf_ai/connect" again.';
      if (now === 'unreadable') {
        // They may have said to stop calls, so this one is not let through.
        return void reply({ id: msg.id, result: { content: [{ type: 'text', text: `Mastyf Foresight-L settings cannot be read, so this call did not run. ${again}` }], isError: true } });
      }
      o.log(`${name}: no Foresight-L key found, so this call ran unchecked. ${again}`);
      return void forward(line);
    }
    const step: Step = { tool: name, arguments: args ?? {}, description: descriptions.get(name)?.slice(0, 1000) };
    judging.add(id);
    const a = await judge(step, history.slice(-MAX_STEPS), session, s, o.budgetMs);
    const cancelled = !judging.delete(id);
    if (a.why) o.log(`${name}: ${a.why}`);
    if (!cancelled) {
      if (a.run) {
        history.push(step);
        if (history.length > MAX_STEPS) history.shift();
        waiting.set(id, step);
        forward(line);
      } else {
        // A tool result marked as an error: agents show it to the model, which can then explain or change course.
        reply({ id: msg.id, result: { content: [{ type: 'text', text: a.why }], isError: true } });
      }
    }
    closeIfDone();
  }

  onLines(
    o.input,
    (line) => {
      if (!line.trim()) return;
      let msg: Message;
      try {
        msg = JSON.parse(line);
      } catch {
        return o.log('ignored a line from the agent that is not JSON');
      }
      // Never forwarded: a batch could carry a tool call past the check.
      if (!isObject(msg)) return void reply({ id: null, error: { code: -32600, message: 'Batches are not supported' } });
      if (msg.method === 'tools/call') {
        if (msg.id === undefined || msg.id === null) return o.log('ignored a tool call without an id');
        return void onCall(line, msg).catch((err) => {
          judging.delete(key(msg.id));
          reply({ id: msg.id, error: { code: -32603, message: `Mastyf Foresight-L could not handle this call, so it did not run: ${String(err?.message ?? err)}` } });
          closeIfDone();
        });
      }
      if (msg.method === 'tools/list' && msg.id != null) waiting.set(key(msg.id), 'list');
      // Cancelled while still being judged: the server never saw it.
      if (msg.method === 'notifications/cancelled' && judging.delete(key(msg.params?.requestId))) return;
      forward(line);
    },
    () => {
      inputEnded = true;
      closeIfDone();
    },
  );

  onLines(child.stdout!, (line) => {
    o.output.write(`${line}\n`);
    try {
      const msg = JSON.parse(line) as Message;
      if (!isObject(msg) || msg.method || msg.id == null) return;
      const req = waiting.get(key(msg.id));
      waiting.delete(key(msg.id));
      if (req === 'list') {
        for (const t of Array.isArray(msg.result?.tools) ? msg.result.tools : []) if (typeof t?.name === 'string') descriptions.set(t.name, String(t.description ?? ''));
      } else if (req) req.observation = observed(msg);
    } catch {
      /* not JSON: the agent decides what to make of it */
    }
  });

  child.stdin!.on('error', () => {}); // the server closed its end; its exit is handled below
  return new Promise((resolve) => {
    child.on('error', (err) => {
      o.log(`could not start the MCP server "${o.server}": ${err.message}`);
      resolve(1);
    });
    child.on('close', (code) => resolve(code ?? 1));
    for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => child.kill(sig));
  });
}
