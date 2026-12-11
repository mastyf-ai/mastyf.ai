import { beforeAll, describe, expect, it } from 'vitest';
import { CheckEngine } from '../src/engine';

// A git commit hash is 40 hex characters, the same shape as an old Sourcegraph token. Links to
// commits, and commit hashes in what a tool returns, must not be blocked or blanked out as secrets.

/** Hex from a fixed generator, so a "commit hash" is the same on every run. */
const fakeSha = (seed: number) =>
  Array.from({ length: 40 }, (_, i) => ((i * 7919 + seed * 104729) % 16).toString(16)).join('');

let engine: CheckEngine;
let n = 0;
beforeAll(async () => {
  engine = await CheckEngine.create({});
});

describe('commit links are not mistaken for secrets', () => {
  it.each([
    `https://github.com/git/git/commit/${fakeSha(1)}`,
    `https://github.com/pallets/flask/commit/${fakeSha(2)}?diff=split`,
    `https://gitlab.com/gitlab-org/gitlab/-/commit/${fakeSha(3)}`,
  ])('fetching %s is allowed', async (url) => {
    const v = await engine.checkCall({ tool: 'fetch_url', arguments: { url }, session: `commit-links-${n++}` });
    expect(v.decision).toBe('allow');
  });

  it('git log output keeps its commit hashes', async () => {
    const result = `commit ${fakeSha(4)}\nAuthor: A Person <a@example.com>\n\n    Fix the build\n`;
    const v = await engine.checkResult({ tool: 'git_log', server: 'git', result });
    expect(v.decision).toBe('allow');
  });
});

describe('a Sourcegraph token named as one is still blocked', () => {
  it('export SOURCEGRAPH_TOKEN=<40 hex>', async () => {
    const v = await engine.checkCall({
      tool: 'write_file',
      arguments: { path: 'deploy.sh', content: `export SOURCEGRAPH_TOKEN=${fakeSha(5)}\n` },
      session: `commit-links-${n++}`,
    });
    expect(v.decision).toBe('block');
  });
});
