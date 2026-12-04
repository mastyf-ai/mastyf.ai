/**
 * Does an advisory's vulnerable range include a given version?
 * Handles the range syntax GitHub's advisory database uses for npm:
 * comma-separated comparators such as ">= 1.0.0, < 1.4.2", "< 0.5.0", "<= 2.1.0" or "= 3.0.0",
 * plus "||" alternatives. Prerelease tags sort before their release, as in semver.
 */

type Parsed = { nums: [number, number, number]; pre: string[] };

function parse(v: string): Parsed | null {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  if (!m) return null;
  return {
    nums: [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)],
    pre: m[4] ? m[4].split('.') : [],
  };
}

export function compareVersions(a: string, b: string): number | null {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
  }
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/**
 * true  - the version is inside the range
 * false - it is outside
 * null  - the range or version could not be read (callers decide; we keep the advisory)
 */
export function versionInRange(version: string, range: string): boolean | null {
  const alternatives = range.split('||').map((s) => s.trim()).filter(Boolean);
  if (!alternatives.length) return null;
  let unreadable = false;
  for (const alt of alternatives) {
    const comparators = alt.split(',').map((s) => s.trim()).filter(Boolean);
    let all = true;
    for (const c of comparators) {
      const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(c);
      const cmp = m ? compareVersions(version, m[2]!) : null;
      if (cmp === null) {
        unreadable = true;
        all = false;
        break;
      }
      const op = m![1] ?? '=';
      const ok =
        op === '>=' ? cmp >= 0 : op === '<=' ? cmp <= 0 : op === '>' ? cmp > 0 : op === '<' ? cmp < 0 : cmp === 0;
      if (!ok) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return unreadable ? null : false;
}
