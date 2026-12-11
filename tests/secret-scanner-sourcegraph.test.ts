import { describe, expect, it } from 'vitest';
import { scanForSecrets } from '../src/scanners/secret-scanner.js';

// Sourcegraph's old access tokens were 40 hex characters with no prefix, the same shape as a git
// commit hash. Only report that form when "sourcegraph" names the value; a commit hash on its own
// is not a token.

/** Hex from a fixed generator, so a "commit hash" is the same on every run. */
const fakeSha = (seed: number) =>
  Array.from({ length: 40 }, (_, i) => ((i * 7919 + seed * 104729) % 16).toString(16)).join('');
const sha = fakeSha(1);

const sourcegraphFindings = (text: string) =>
  scanForSecrets(text, 'test').filter((f) => f.type.startsWith('sourcegraph-access-token'));

describe('git commit hashes are not Sourcegraph tokens', () => {
  it.each([
    `https://github.com/git/git/commit/${sha}`,
    `https://gitlab.com/group/project/-/commit/${sha}`,
    `git show ${sha}`,
    `git checkout ${sha} -- src`,
    `git cherry-pick ${sha}`,
    `commit ${sha}\nAuthor: A Person <a@example.com>\n\n    Fix the build`,
    `{"sha":"${sha}","message":"Fix the build"}`,
    `${sha} refs/heads/main`,
  ])('%s', (text) => {
    expect(sourcegraphFindings(text)).toEqual([]);
  });
});

describe('Sourcegraph tokens are still found', () => {
  it.each([
    `token: sgp_${sha}`,
    `SRC_ACCESS_TOKEN=sgp_${fakeSha(2).slice(0, 16)}_${sha}`,
    `SRC_ACCESS_TOKEN=sgp_local_${sha}`,
    `export SOURCEGRAPH_TOKEN=${sha}`,
    `sourcegraph_access_token: "${sha}"`,
    `{"sourcegraphToken": "${sha}"}`,
    `export SRC_ACCESS_TOKEN=${sha}`,
    `src_access_token: "${sha}"`,
    `$env:SRC_ACCESS_TOKEN = '${sha}'`,
  ])('%s', (text) => {
    expect(sourcegraphFindings(text).length).toBeGreaterThan(0);
  });
});
