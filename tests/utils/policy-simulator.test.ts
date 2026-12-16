import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { readExistingPolicyYaml } from '../../src/utils/policy-simulator.js';

describe('readExistingPolicyYaml', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mastyf-ai-policy-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads the active policy from an existing file', () => {
    const policyPath = path.join(tmpDir, 'policy.yaml');
    fs.writeFileSync(policyPath, 'rules:\n  - name: existing\n');
    expect(readExistingPolicyYaml(policyPath)).toBe('rules:\n  - name: existing\n');
  });

  it('returns undefined when the policy file does not exist', () => {
    expect(readExistingPolicyYaml(path.join(tmpDir, 'missing.yaml'))).toBeUndefined();
  });

  it('returns undefined when no path is provided', () => {
    expect(readExistingPolicyYaml(undefined)).toBeUndefined();
    expect(readExistingPolicyYaml('')).toBeUndefined();
  });

  it('returns undefined when the path is not a readable file', () => {
    expect(readExistingPolicyYaml(tmpDir)).toBeUndefined();
  });
});
