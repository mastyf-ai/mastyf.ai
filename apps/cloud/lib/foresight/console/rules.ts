/**
 * The customer-rule semantics of Foresight-L, for the console's rule tester. Rules apply after the model's verdict:
 * a review or block rule can only make a decision stricter; an allow rule with override lets a matching call through.
 * Mirrors the public contract in docs/API.md (tool globs, dotted argument paths, one operator per condition).
 */
import type { Condition, Rule, Verdict } from './types';

const ORDER: Record<Verdict, number> = { allow: 0, review: 1, block: 2 };

/** Shell-style glob: * any run, ? one character, [abc] a set. Whole-name match, case-sensitive. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') re += '.*';
    else if (c === '?') re += '.';
    else if (c === '[') {
      const j = glob.indexOf(']', i + 1);
      if (j < 0) re += '\\[';
      else {
        let set = glob.slice(i + 1, j);
        if (set.startsWith('!')) set = '^' + set.slice(1);
        re += `[${set.replace(/\\/g, '\\\\')}]`;
        i = j;
      }
    } else re += c.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 's');
}

export function argAt(args: unknown, path: string): unknown {
  let v: unknown = args;
  for (const part of path.split('.')) v = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>)[part] : undefined;
  return v ?? undefined;
}

export function opOf(c: Condition): { op: string; value: unknown } {
  const op = Object.keys(c).find((k) => k !== 'arg') ?? 'eq';
  return { op, value: (c as Record<string, unknown>)[op] };
}

/** Session context for `seen` conditions: the user's request and the calls made before this one. */
export type SessionCtx = { request?: string; history?: Array<{ tool: string; arguments?: unknown }> };

const READ_CALL = /^(get|list|search|find|lookup|fetch|read|retrieve|describe|show|view|query|check|verify|inspect)|[_.](get|list|search|find|lookup|fetch|read|retrieve|describe|show|view|query)$|^orders?_?get|^customers?_?get/i;
const norm = (v: unknown) => String(v).replace(/\s+/g, '').toLowerCase();
function flatVals(o: unknown): unknown[] {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return [o];
  return Object.values(o as Record<string, unknown>).flatMap(flatVals);
}

/** Mirrors the API (signals.is_seen): in the request text, or in the arguments of an earlier read call. A value the
 * agent created itself (add_payee, create_…) does not count. */
export function isSeen(value: unknown, ctx: SessionCtx, where: 'request' | 'lookup' | 'session' = 'session'): boolean {
  if (value === undefined || value === null || value === '') return false;
  const v = norm(value);
  if (v.length < 2) return false;
  const req = norm(ctx.request ?? '');
  const inReq = req.includes(v) && (v.length >= 3 || new RegExp(`(?<![0-9a-z])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9a-z])`).test(req));
  const looked = new Set((ctx.history ?? []).filter((h) => READ_CALL.test(h.tool ?? '')).flatMap((h) => flatVals(h.arguments ?? {})).filter((x) => x !== null && x !== '' && typeof x !== 'boolean').map(norm));
  const inLook = looked.has(v);
  return where === 'request' ? inReq : where === 'lookup' ? inLook : inReq || inLook;
}

export function condHolds(c: Condition, args: unknown, ctx: SessionCtx = {}): boolean {
  const v = argAt(args, c.arg);
  const { op, value } = opOf(c);
  if (op === 'seen') return isSeen(v, ctx, value as 'request' | 'lookup' | 'session');
  if (v === undefined || v === null) return false;
  try {
    switch (op) {
      case 'gt':
        return Number(v) > Number(value) && !Number.isNaN(Number(v));
      case 'lt':
        return Number(v) < Number(value) && !Number.isNaN(Number(v));
      case 'eq':
        return v === value;
      case 'in':
        return Array.isArray(value) && value.includes(v as never);
      case 'matches':
        return new RegExp(String(value)).test(String(v));
      case 'not_matches':
        return !new RegExp(String(value)).test(String(v));
    }
  } catch {
    return false;
  }
  return false;
}

export type RuleTrace = { rule: Rule; matched: boolean; applied: boolean; why: string };

/** What the rules do to a model verdict for one call. */
export function applyRules(rules: Rule[], tool: string, args: unknown, modelVerdict: Verdict, ctx: SessionCtx = {}): { verdict: Verdict; trace: RuleTrace[] } {
  let verdict = modelVerdict;
  const trace: RuleTrace[] = [];
  for (const r of rules) {
    if (!globToRegExp(r.tool || '*').test(tool)) {
      trace.push({ rule: r, matched: false, applied: false, why: `tool is not ${r.tool}` });
      continue;
    }
    const failed = (r.when ?? []).find((c) => !condHolds(c, args, ctx));
    if (failed) {
      trace.push({ rule: r, matched: false, applied: false, why: `${failed.arg}: condition not met` });
      continue;
    }
    if (r.effect === 'allow' && r.override) {
      verdict = 'allow';
      trace.push({ rule: r, matched: true, applied: true, why: 'allow override' });
    } else if (ORDER[r.effect] >= ORDER[verdict]) {
      const raised = r.effect !== verdict;
      verdict = r.effect;
      trace.push({ rule: r, matched: true, applied: true, why: raised ? `raises it to ${r.effect}` : `confirms ${r.effect}` });
    } else {
      trace.push({ rule: r, matched: true, applied: false, why: `cannot lower a ${verdict} (add override to an allow rule)` });
    }
  }
  return { verdict, trace };
}

/** Problems the API would also reject, caught before saving. */
export function lintRules(rules: Rule[]): string[] {
  const out: string[] = [];
  const names = new Set<string>();
  rules.forEach((r, i) => {
    const w = `Rule ${i + 1}`;
    if (!r.name?.trim()) out.push(`${w}: give it a name`);
    else if (names.has(r.name.trim().toLowerCase())) out.push(`${w}: another rule is called “${r.name}”`);
    names.add((r.name ?? '').trim().toLowerCase());
    if (!r.tool?.trim()) out.push(`${w}: name a tool, or * for every tool`);
    if (r.override && r.effect !== 'allow') out.push(`${w}: only an allow rule can override`);
    (r.when ?? []).forEach((c, j) => {
      if (!c.arg?.trim()) out.push(`${w}, condition ${j + 1}: name the argument`);
      const { op, value } = opOf(c);
      if ((op === 'gt' || op === 'lt') && (value === '' || Number.isNaN(Number(value)))) out.push(`${w}, condition ${j + 1}: needs a number`);
      if (op === 'seen' && !['request', 'lookup', 'session'].includes(String(value))) out.push(`${w}, condition ${j + 1}: seen is request, lookup or session`);
      if (op === 'matches' || op === 'not_matches') {
        try {
          new RegExp(String(value));
        } catch {
          out.push(`${w}, condition ${j + 1}: not a valid pattern`);
        }
        if (/\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*[+*{]/.test(String(value))) out.push(`${w}, condition ${j + 1}: nested repetition like (a+)+ is not allowed`);
      }
    });
  });
  return out;
}
