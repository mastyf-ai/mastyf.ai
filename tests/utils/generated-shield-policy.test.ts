import { describe, expect, it } from 'vitest';
import yaml from 'js-yaml';
import { parsePolicyConfig } from '../../src/policy/policy-schema.js';
import { PolicyEngine } from '../../src/policy/policy-engine.js';
import { _resetTrustGate, _setVerdict, registerServerPackage } from '../../src/utils/trust-gate.js';
import { shieldPolicyFromManifest } from '../../apps/cloud/lib/policy-from-manifest';

// Tools as the live probe recorded them for @modelcontextprotocol/server-filesystem 2.4.1.
const live = {
  status: 'ok',
  ranAt: '2026-12-04T13:00:00.000Z',
  tools: [
    { name: 'read_text_file', risk: 'medium', capabilities: ['file-read'] },
    { name: 'write_file', risk: 'high', capabilities: ['file-write'] },
    { name: 'list_directory', risk: 'medium', capabilities: ['file-read'] },
  ],
  behaviour: { egress: [] },
};

describe('the Shield policy generated from a live probe', () => {
  const text = shieldPolicyFromManifest(
    { ecosystem: 'npm', name: '@modelcontextprotocol/server-filesystem', id: '@modelcontextprotocol/server-filesystem' },
    '2.4.1', 85, live,
  )!;
  const config = parsePolicyConfig(yaml.load(text));
  const call = (toolName: string, args: Record<string, unknown>) =>
    new PolicyEngine(config).evaluate({ serverName: 'fs', toolName, arguments: args, requestId: 1, requestTokens: 10, timestamp: new Date().toISOString() });

  it('is valid for Shield', () => {
    expect(config.policy.trust_gate?.min_score).toBe(75);
  });

  it('enforces what was observed', () => {
    _resetTrustGate();
    registerServerPackage('fs', 'npx', ['-y', '@modelcontextprotocol/server-filesystem@2.4.1']);
    _setVerdict('fs', { status: 'scored', packageId: '@modelcontextprotocol/server-filesystem', score: 85, scoredVersion: '2.4.1', criticalLiveFindings: [], checkedAt: Date.now() });
    expect(call('read_text_file', { path: '/data/notes.txt' }).action).toBe('pass');
    expect(call('read_text_file', { path: '../../../etc/passwd' }).action).toBe('block');
    expect(call('read_text_file', { path: '/home/me/.ssh/id_rsa' }).action).toBe('block');
    expect(call('delete_everything', {}).action).toBe('block'); // not exposed by the probed release
    expect(call('write_file', { path: '/data/x.txt', content: 'hi' }).action).toBe('flag');
  });
});
