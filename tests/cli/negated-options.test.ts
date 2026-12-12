/**
 * Commander stores a `--no-foo` option as `foo: false` (and `foo: true` when the flag is absent).
 * It never sets `noFoo`. Reading `opts.noFoo` silently ignores the flag: `start --no-apply-ide`
 * still patched IDE configs and `analyze --no-llm` still called Ollama.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cliSource = fs.readFileSync(path.join(repoRoot, 'src/cli.ts'), 'utf8');

const camel = (flag: string) => flag.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** Every `.option('--no-…', '<description>'[, default])` in src/cli.ts. */
const negated = [
  ...cliSource.matchAll(/\.option\(\s*'--no-([a-z][a-z-]*)'\s*,\s*'(?:[^'\\]|\\.)*'\s*(,[^)]*)?\)/g),
].map((m) => ({ flag: m[1]!, extra: m[2] }));

describe('negated CLI options', () => {
  it('finds the negated options (guards the regex itself)', () => {
    expect(negated.map((n) => n.flag)).toEqual(expect.arrayContaining(['apply-ide', 'llm']));
  });

  it.each(negated)('--no-$flag is read as opts.<name> === false, never opts.no<Name>', ({ flag }) => {
    const name = camel(flag);
    const wrong = `no${name[0]!.toUpperCase()}${name.slice(1)}`;
    expect(cliSource).not.toMatch(new RegExp(`opts\\.${wrong}\\b`));
    expect(cliSource).toMatch(new RegExp(`opts\\.${name} === false`));
  });

  it.each(negated)('--no-$flag has no default value (a default of false would turn it on always)', ({ extra }) => {
    // Only the description may follow the flag.
    expect(extra).toBeUndefined();
  });

  it('commander gives applyIde/llm, not noApplyIde/noLlm', () => {
    const parse = (...args: string[]) => {
      let seen: Record<string, unknown> = {};
      const program = new Command();
      program.command('start').option('--no-apply-ide', 'x').action((o) => (seen = { ...o }));
      program.command('analyze').option('--no-llm', 'x').action((o) => (seen = { ...o }));
      program.parse(['node', 'cli', ...args], { from: 'node' });
      return seen;
    };
    expect(parse('start')).toEqual({ applyIde: true });
    expect(parse('start', '--no-apply-ide')).toEqual({ applyIde: false });
    expect(parse('analyze')).toEqual({ llm: true });
    expect(parse('analyze', '--no-llm')).toEqual({ llm: false });
  });
});
