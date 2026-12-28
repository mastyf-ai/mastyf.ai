// Builds the pip packages from the npm ones: node packages/pip/build.mjs [connect] [check] [foresight-mcp]
// A pip package is the npm program in one file, plus launcher.py. Name, version and description come from the npm
// package.json, so the two can't drift apart. Wheels go to packages/pip/dist. Needs Python 3.9+ with pip, or uv.
// --published packs the file npm already serves for that version, so one version number never means two programs.
// Only check needs it: connect's messages name the pip command, and foresight-mcp is bundled with its libraries.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packages = resolve(here, '..');
const { build } = createRequire(join(packages, 'connect/package.json'))('esbuild');
const node = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' });

/** `program` builds the single file and returns its path. `commands` are what pip installs. */
const PIP = {
  connect: {
    name: 'mastyf-connect',
    commands: ['mastyf-connect'],
    program() {
      node(join(packages, 'connect/esbuild.mjs'), '--pip');
      return join(packages, 'connect/dist/pip/mastyf-connect.cjs');
    },
  },
  check: {
    name: 'mastyf-check',
    commands: ['mastyf-check'],
    program() {
      node(join(packages, 'check/esbuild.mjs'));
      return join(packages, 'check/dist/mastyf-check.cjs');
    },
  },
  'foresight-mcp': {
    name: 'mastyf-foresight-mcp',
    commands: ['mastyf-foresight-mcp', 'foresight-mcp'], // the first lets uvx run it by the package's name
    async program(out) {
      const outfile = join(out, 'program.mjs');
      await build({
        entryPoints: [join(packages, 'foresight-mcp/index.js')],
        outfile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node20',
        // some bundled libraries still call require()
        banner: { js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
        legalComments: 'inline',
        logLevel: 'warning',
      });
      return outfile;
    },
  },
};

/** The program inside the npm release of this version. */
function published(npm, out) {
  const [tarball] = JSON.parse(execFileSync(`npm pack ${npm.name}@${npm.version} --json`, { cwd: out, shell: true, encoding: 'utf8' }));
  execFileSync('tar', ['-xzf', tarball.filename], { cwd: out });
  return join(out, 'package', Object.values(npm.bin)[0]);
}

const usePublished = process.argv.includes('--published');
const chosen = process.argv.slice(2).filter((a) => a !== '--published');
const unknown = chosen.filter((c) => !PIP[c]);
if (unknown.length) throw new Error(`unknown package: ${unknown.join(', ')}. Known: ${Object.keys(PIP).join(', ')}`);
const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });

for (const id of chosen.length ? chosen : Object.keys(PIP)) {
  const { name, commands, program } = PIP[id];
  const npm = JSON.parse(readFileSync(join(packages, id, 'package.json'), 'utf8'));
  const module = name.replaceAll('-', '_');
  const project = join(dist, 'build', id);
  const code = join(project, module);
  mkdirSync(code, { recursive: true });
  const file = usePublished && id === 'check' ? published(npm, project) : await program(code);
  const target = join(code, `program${file.slice(file.lastIndexOf('.'))}`);
  if (file !== target) copyFileSync(file, target);
  copyFileSync(join(here, 'launcher.py'), join(code, '__init__.py'));
  copyFileSync(join(packages, id, 'LICENSE'), join(project, 'LICENSE'));
  copyFileSync(join(here, `${id}.md`), join(project, 'README.md'));
  const q = JSON.stringify; // a JSON string is also a TOML string
  writeFileSync(
    join(project, 'pyproject.toml'),
    `[build-system]
requires = ["hatchling>=1.27"]
build-backend = "hatchling.build"

[project]
name = ${q(name)}
version = ${q(npm.version)}
description = ${q(npm.description)}
readme = "README.md"
license = ${q(npm.license)}
license-files = ["LICENSE"]
requires-python = ">=3.9"
authors = [{ name = "Mastyf Labs Private Limited" }]
keywords = ["mcp", "ai-agents", "guardrails", "security", "mastyf"]
dependencies = ["nodejs-wheel-binaries>=22.12,<25"]

[project.scripts]
${commands.map((c) => `${c} = "${module}:main"`).join('\n')}

[project.urls]
Homepage = ${q(npm.homepage)}
Repository = "https://github.com/mastyf-ai/mastyf.ai"

[tool.hatch.build.targets.wheel]
packages = [${q(module)}]
`,
  );
  const uv = spawnSync('uv', ['--version']).status === 0;
  if (uv) execFileSync('uv', ['build', '--wheel', '--out-dir', dist, project], { stdio: 'inherit' });
  else execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'pip', 'wheel', '--no-deps', '-w', dist, project], { stdio: 'inherit' });
}
