/**
 * URL and file paths are written in the base64 alphabet (letters, digits and '/'), so a long one looks
 * like an encoded blob to block-encoding-evasion: `com/pallets/flask/issues/5000` is a 29-character run.
 * These helpers tell the two apart, so the rule can judge each part of a real path on its own.
 *
 * A run is only treated as a path when all three hold:
 *  1. it sits where a path does: inside a URL, at the root of a path, or before a file extension;
 *  2. it is shaped like one: word-like parts between slashes, or hashes and IDs written in hex;
 *  3. it isn't encoded text: with its slashes taken out it doesn't decode to readable text, as base64
 *     or, when it holds a hex part, as hex.
 * Encoded text has to beat all three at once to be let through, and the encoding guard still decodes
 * and checks whatever it can read.
 */

/** One part of a path: letters optionally followed by digits (issues, TypeScript, v2), or digits alone (5000). */
const PATH_PART = /^(?:[A-Za-z]{1,40}[0-9]{0,12}|[0-9]{1,20})$/;

/**
 * A hash or ID written in hex, all in one case, up to a SHA-256: a commit (2f1e3a4b...), a build or
 * cache folder (6509529bf363052c), a UUID's pieces, a Docker layer. Digits-only and a-f-only parts
 * match too; they are word-shaped already.
 */
const HEX_PART = /^(?:[0-9a-f]{1,64}|[0-9A-F]{1,64})$/;

/** A hash-like part: hex that isn't shaped like a word (6509529bf363052c, not 5000 or cafe). */
function isHashPart(part: string): boolean {
  return HEX_PART.test(part) && !PATH_PART.test(part);
}

/** A run of base64-alphabet characters long enough for the rule to look at. */
const BASE64_RUN = /[A-Za-z0-9+/]{20,}={0,2}/g;

/** A URL scheme (https://, file://, git+ssh://) in the text just before a run. */
const URL_SCHEME = /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s"'<>]*$/;

/**
 * The text before a run is the start of a rooted path that runs, without a break, up to the run:
 * `C:/Users/Public/mastyf-` before `demo/workspace/...`. The token has to begin at a quote, a space or
 * the start of the text, with a drive (`C:/`, `C:\\`), `~/`, `./`, `../` or `/`, and contain only path
 * characters after that. A folder name with a dash in it splits a path into several runs, and only the
 * first one starts with '/'.
 */
const ROOTED_PATH_BEFORE = /(?:^|[\s"'`<>(\[,=])(?:[A-Za-z]:(?:\/|\\{1,2})|~\/|\.{1,2}\/|\/)[A-Za-z0-9._~\-/\\]*$/;

/** A file extension right after a run (.tsx, .py, .json). */
const FILE_EXTENSION = /^\.[A-Za-z0-9]{1,10}(?![A-Za-z0-9])/;

function isPrintable(byte: number): boolean {
  return (byte >= 0x20 && byte <= 0x7e) || byte === 0x09 || byte === 0x0a || byte === 0x0d;
}

function isLetterOrSpace(byte: number): boolean {
  return (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a) || byte === 0x20;
}

/**
 * True when the run, with its slashes removed, decodes as base64 to readable text. Slashes can be put
 * into encoded text so that every part looks like a word (aWdub3/JlIGFsbCBwcmV2/...), and they stop the
 * encoding guard from decoding it; taking them out restores the text. Each of the four base64 alignments
 * is tried, because removing a slash that belonged to the encoded data shifts what follows.
 *
 * Readable means, at any alignment, 90% or more printable bytes or 12 printable bytes in a row; or,
 * across the alignments together, 3 or more stretches of 6+ letters or spaces (correctly decoded
 * fragments of words, even when misalignment chops the text up). Measured: 20,000 generated paths
 * decode to at most 10 printable bytes in a row; 1,195 of 1,200 attack strings packed with up to 9
 * genuine slashes are caught by this test alone.
 */
export function decodesToText(run: string): boolean {
  const joined = run.replace(/\//g, '');
  return anyReadable([0, 1, 2, 3].map((offset) => Buffer.from(joined.slice(offset), 'base64')), 0);
}

/**
 * True when the hex parts of a run, joined, decode to readable text: hex-encoded instructions or a
 * secret, whole or cut into short folder names. Both nibble alignments are tried, because an odd-length
 * part shifts what follows. Every hex-shaped part is joined, digits-only ones included, so text can't
 * hide in parts that look like numbers. A real hash decodes to random bytes.
 */
export function hexDecodesToText(run: string): boolean {
  const joined = run
    .split('/')
    .filter((p) => HEX_PART.test(p))
    .join('');
  return anyReadable(
    [0, 1].map((offset) => {
      const body = joined.slice(offset);
      return Buffer.from(body.slice(0, body.length - (body.length % 2)), 'hex');
    }),
    8,
  );
}

/**
 * Readable means, in any one decoding, `minRatioBytes` bytes or more of which 90% are printable, or
 * 12 printable bytes in a row; or, across the decodings together, 3 or more stretches of 6+ letters or
 * spaces (correctly decoded fragments of words, even when misalignment chops the text up).
 */
function anyReadable(decodings: Buffer[], minRatioBytes: number): boolean {
  let wordStretches = 0;
  for (const bytes of decodings) {
    if (bytes.length === 0) continue;
    let printable = 0;
    let streak = 0;
    let letters = 0;
    for (const byte of bytes) {
      if (isPrintable(byte)) {
        printable++;
        if (++streak >= 12) return true;
      } else {
        streak = 0;
      }
      if (isLetterOrSpace(byte)) {
        if (++letters === 6) wordStretches++;
      } else {
        letters = 0;
      }
    }
    if (bytes.length >= minRatioBytes && printable / bytes.length >= 0.9) return true;
  }
  return wordStretches >= 3;
}

/**
 * True when a run is shaped like a path and isn't encoded text: at least two parts between slashes, no
 * '+' and no '=' padding, every part word-shaped or a hash, and no readable text once the slashes are
 * taken out (as base64, or as hex when a part is a hash).
 */
export function isPathLikeRun(run: string): boolean {
  if (!run.includes('/') || run.includes('+') || run.includes('=')) return false;
  const parts = run.split('/').filter((p) => p.length > 0);
  if (parts.length < 2 || !parts.every((p) => PATH_PART.test(p) || isHashPart(p))) return false;
  if (decodesToText(run)) return false;
  return !parts.some(isHashPart) || !hexDecodesToText(run);
}

/**
 * True when the run sits where a path does: after a URL scheme (`https://github.com/...`: the run is
 * the domain ending and path), at the root of a path (it starts with '/': `/home/...`, `C:/Users/...`,
 * `~/...`, `./...`), right before a file extension (`.../page.tsx`), or further along a rooted path
 * (`C:/Users/Public/mastyf-demo/workspace/...`: the run after the dash). A bare string in an argument
 * has none of these.
 */
export function isInPathPosition(text: string, start: number, run: string): boolean {
  if (run.startsWith('/')) return true;
  if (FILE_EXTENSION.test(text.slice(start + run.length, start + run.length + 12))) return true;
  const before = text.slice(Math.max(0, start - 512), start);
  return URL_SCHEME.test(before) || ROOTED_PATH_BEFORE.test(before);
}

/**
 * The text with the slashes of every real path turned into spaces, so a path is judged part by part,
 * and its hash parts turned into dashes, because a commit or a SHA-256 folder is a long hex run on its
 * own. The length is unchanged, and every other character (including any encoded blob) is left as it is.
 */
export function maskPathRuns(text: string): string {
  return text.replace(BASE64_RUN, (run: string, start: number) =>
    isInPathPosition(text, start, run) && isPathLikeRun(run)
      ? run
          .split('/')
          .map((p) => (isHashPart(p) ? '-'.repeat(p.length) : p))
          .join(' ')
      : run,
  );
}

/**
 * A git object id standing on its own: 40 hex characters (SHA-1) or 64 (SHA-256), all in one case, with
 * no other base64-alphabet character touching either end.
 */
const OBJECT_ID_RUN = /(?<![A-Za-z0-9+/=])(?:[0-9a-f]{40}|[0-9A-F]{40}|[0-9a-f]{64}|[0-9A-F]{64})(?![A-Za-z0-9+/=])/g;

/**
 * A word naming a hash right before it, with only a separator between: `commit <sha>`, `"sha":"<sha>"`,
 * `"headSha": "<sha>"`, `commit_id=<sha>`, `@sha256:<digest>`. Run on lowercased text with camelCase split.
 */
const HASH_NAME_BEFORE =
  /(?<![a-z0-9])(?:commit|commits|sha|sha1|sha256|ref|rev|revision|oid|hash|digest|checksum)(?:[ _-]?id)?[\s"':=@]{1,4}$/;

/**
 * An argument of a git command: `git show <sha>`, `git checkout <sha>`, `git diff <sha> <sha>`,
 * `git log <sha>..<sha>`. At most three arguments in between, none with a quote in it, so the match can't
 * reach back across the fields of a JSON object.
 */
const GIT_ARGUMENT_BEFORE = /(?<![a-z0-9])git\s+[a-z][a-z-]*(?:\s+[^\s"'`]+){0,3}?(?:\s+|\.{2,3})$/;

/** How far back the word or command may start: `git diff <40 hex> ` puts the second hash 50 characters on. */
const HASH_CONTEXT_WINDOW = 64;

/** A value holding more hashes than this is judged as a blob: `git diff A B` has two. */
const MAX_MASKED_HASHES = 2;

/**
 * A real hash decodes to random bytes, of which about 37% are printable. Text with junk bytes put in to
 * get past the readable-text test stays mostly printable. Measured on a million random hashes, 1 in 1,000
 * 40-character hashes and 1 in 8,000 64-character ones are above this share, and stay blocked.
 */
const MAX_PRINTABLE_SHARE = 0.7;

function isNamedAsHash(text: string, start: number): boolean {
  let before = text.slice(Math.max(0, start - HASH_CONTEXT_WINDOW), start);
  before = before.slice(before.lastIndexOf('\n') + 1);
  // headSha, commitId: split camelCase so each word stands alone.
  before = before.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return HASH_NAME_BEFORE.test(before) || GIT_ARGUMENT_BEFORE.test(before);
}

function printableShare(run: string): number {
  const bytes = Buffer.from(run, 'hex');
  let printable = 0;
  for (const byte of bytes) if (isPrintable(byte)) printable++;
  return printable / bytes.length;
}

/**
 * True when text has filler put in at a regular spacing: with every k-th byte dropped (k from 2 to 5, at
 * any starting point), every byte left is printable. Filler at every 2nd or 3rd byte keeps the printable
 * share under MAX_PRINTABLE_SHARE, whatever the filler bytes are. Random bytes almost never pass this:
 * measured on a million random hashes, it adds about 1 in 10,000 40-character ones, and no 64-character ones.
 */
function hasRegularFiller(run: string): boolean {
  const bytes = Buffer.from(run, 'hex');
  for (let k = 2; k <= 5; k++) {
    for (let phase = 0; phase < k; phase++) {
      let kept = 0;
      let printable = 0;
      for (let i = 0; i < bytes.length; i++) {
        if (i % k === phase) continue;
        kept++;
        if (isPrintable(bytes[i])) printable++;
      }
      if (kept >= 8 && printable === kept) return true;
    }
  }
  return false;
}

/**
 * The text with its git commit hashes and SHA-256 digests turned into dashes, so block-encoding-evasion
 * doesn't take `git show <sha>` or `{"ref": "<sha>"}` for a hex blob. A run is only a hash when:
 *  1. it is exactly a hash's length (40 or 64), in one case, standing alone;
 *  2. a word naming a hash comes right before it, or it is an argument of a git command;
 *  3. it decodes to random-looking bytes: at most MAX_PRINTABLE_SHARE printable, no readable text and no
 *     text with filler at a regular spacing, in any of the hashes, alone or joined together;
 *  4. there are no more than MAX_MASKED_HASHES of them, so text can't be cut into many hash-sized pieces.
 * Otherwise nothing is masked and the rule judges the text as before. The length is unchanged.
 */
export function maskCommitHashes(text: string): string {
  const hashes: Array<{ run: string; start: number }> = [];
  for (const match of text.matchAll(OBJECT_ID_RUN)) {
    const run = match[0];
    const start = match.index ?? 0;
    if (isNamedAsHash(text, start)) hashes.push({ run, start });
  }
  if (hashes.length === 0 || hashes.length > MAX_MASKED_HASHES) return text;
  const joined = hashes.map((h) => h.run).join('');
  if (hexDecodesToText(joined) || hasRegularFiller(joined)) return text;
  if (
    hashes.some(
      (h) => hexDecodesToText(h.run) || hasRegularFiller(h.run) || printableShare(h.run) > MAX_PRINTABLE_SHARE,
    )
  ) {
    return text;
  }
  let out = text;
  for (const { run, start } of hashes) {
    out = out.slice(0, start) + '-'.repeat(run.length) + out.slice(start + run.length);
  }
  return out;
}

/** What block-encoding-evasion judges: the text with real paths and commit hashes masked. */
export function maskForEncodingRule(text: string): string {
  return maskCommitHashes(maskPathRuns(text));
}
