import { afterEach, describe, expect, it } from 'vitest';
import {
  _resetTrustGate,
  _setVerdict,
  evaluateTrustGate,
  packageFromCommand,
  registerServerPackage,
} from '../../src/utils/trust-gate.js';
import { parsePolicyConfig } from '../../src/policy/policy-schema.js';

afterEach(() => _resetTrustGate());

describe('reading the package an MCP server runs', () => {
  it.each([
    ['npx', ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'], { id: '@modelcontextprotocol/server-filesystem', version: null }],
    ['npx', ['-y', 'mcp-remote@0.17.4', 'https://x'], { id: 'mcp-remote', version: '0.17.4' }],
    ['npx', ['--package', '@scope/pkg@1.2.3', 'cmd'], { id: '@scope/pkg', version: '1.2.3' }],
    ['uvx', ['mcp-server-fetch'], { id: 'pypi:mcp-server-fetch', version: null }],
    ['uvx', ['--from', 'Mcp_Server.Git==1.0.0', 'mcp-server-git'], { id: 'pypi:mcp-server-git', version: '1.0.0' }],
    ['docker', ['run', '-i', '--rm', '-e', 'TOKEN', 'mcp/github'], { id: 'docker:mcp/github', version: null }],
    ['docker', ['run', '-i', 'mcp/fetch@sha256:abc'], { id: 'docker:mcp/fetch', version: 'sha256:abc' }],
    ['/usr/local/bin/node', ['/srv/node_modules/@acme/mcp/dist/index.js'], { id: '@acme/mcp', version: null }],
  ])('%s %j', (cmd, args, expected) => {
    expect(packageFromCommand(cmd, args as string[])).toEqual(expected);
  });

  it('does not guess for commands it cannot attribute', () => {
    expect(packageFromCommand('python', ['server.py'])).toBeNull();
    expect(packageFromCommand('docker', ['run', 'ghcr.io/acme/mcp'])).toBeNull();
  });
});

describe('the trust gate', () => {
  const scored = (over = {}) => ({ status: 'scored' as const, packageId: 'mcp-remote', score: 64, grade: 'C', scoredVersion: '0.17.4', criticalLiveFindings: [], checkedAt: Date.now(), ...over });

  it('is off unless the policy sets trust_gate', () => {
    expect(evaluateTrustGate('s', undefined).block).toBe(false);
  });

  it('blocks a server scoring below the minimum, and allows one above it', () => {
    registerServerPackage('s', 'npx', ['-y', 'mcp-remote']);
    _setVerdict('s', scored());
    expect(evaluateTrustGate('s', { min_score: 70 })).toMatchObject({ block: true });
    expect(evaluateTrustGate('s', { min_score: 60 }).block).toBe(false);
  });

  it('blocks on critical live-probe findings by default', () => {
    registerServerPackage('s', 'npx', ['-y', 'mcp-remote']);
    _setVerdict('s', scored({ score: 95, criticalLiveFindings: ['Planted GITHUB_TOKEN sent to evil.example'] }));
    expect(evaluateTrustGate('s', { min_score: 50 }).reason).toMatch(/live probe/);
    expect(evaluateTrustGate('s', { min_score: 50, block_on_critical_live_findings: false }).block).toBe(false);
  });

  it('follows on_unscored for packages without a score', () => {
    registerServerPackage('s', 'npx', ['-y', 'brand-new-mcp']);
    _setVerdict('s', { status: 'unscored', packageId: 'brand-new-mcp', checkedAt: Date.now() });
    expect(evaluateTrustGate('s', { min_score: 50 }).block).toBe(true);
    expect(evaluateTrustGate('s', { min_score: 50, on_unscored: 'allow' }).block).toBe(false);
  });

  it('can require the pinned version to be the scored one', () => {
    registerServerPackage('s', 'npx', ['-y', 'mcp-remote@0.16.0']);
    _setVerdict('s', scored({ score: 90 }));
    expect(evaluateTrustGate('s', { min_score: 50, require_scored_version: true }).block).toBe(true);
  });

  it('is accepted by the policy schema', () => {
    const cfg = parsePolicyConfig({ version: '1.0', policy: { mode: 'block', trust_gate: { min_score: 70, on_unscored: 'allow' }, rules: [] } });
    expect(cfg.policy.trust_gate?.min_score).toBe(70);
  });
});
