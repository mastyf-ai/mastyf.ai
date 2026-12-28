/**
 * End-to-End test: mastyf-ai proxy with a real policy file.
 *
 * Spawns the CLI as a child process, sends JSON-RPC messages over stdin,
 * captures stdout, and verifies that the default-policy.yaml rules
 * correctly block/flag/pass tool calls.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';
import { writeFileSync, unlinkSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_POLICY = path.resolve(PROJECT_ROOT, 'default-policy.yaml');
const ECHO_SERVER = path.resolve(PROJECT_ROOT, 'benchmarks', 'fixtures', 'echo-server.cjs');
const TEST_CONFIG_PATH = path.resolve(__dirname, 'test-config.json');
const E2E_DB_PATH = process.env.MASTYF_AI_DB_PATH
  || join(mkdtempSync(join(tmpdir(), 'mastyf-ai-e2e-')), 'history.db');

function createTestConfig(): void {
  const config = {
    mcpServers: {
      'e2e-echo': {
        command: 'node',
        args: [ECHO_SERVER],
        env: {},
        transport: 'stdio',
      },
    },
  };
  writeFileSync(TEST_CONFIG_PATH, JSON.stringify(config));
}

function cleanupTestConfig(): void {
  try { unlinkSync(TEST_CONFIG_PATH); } catch {}
}

function makeRpc(id: number | string, method: string, params: Record<string, unknown> = {}): string {
  return JSON.stringify({ jsonrpc: '2.0', id: String(id), method, params }) + '\n';
}

interface RpcResponse {
  jsonrpc: string;
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string };
}

// Startup takes about 3s on an idle machine and much longer while the rest of the suite runs.
const STARTUP_TIMEOUT_MS = 30_000;

// Opt out with SKIP_E2E=true (e.g. local quick runs); CI runs these after build
const SKIP_E2E = process.env['SKIP_E2E'] === 'true';

describe('E2E: Proxy with default-policy.yaml', () => {
  let proc: ChildProcess | null = null;
  let responses: RpcResponse[] = [];
  let rl: ReturnType<typeof createInterface> | null = null;
  let stderr = '';

  afterAll(() => {
    stopProxy();
    cleanupTestConfig();
  });

  function stopProxy(): void {
    if (rl) {
      rl.close();
      rl.removeAllListeners();
      rl = null;
    }
    if (proc) {
      proc.kill();
      proc = null;
    }
    responses = [];
    stderr = '';
  }

  async function startProxy(): Promise<void> {
    stopProxy();
    createTestConfig();

    return new Promise((_resolve, reject) => {
      proc = spawn('node', [
        path.resolve(PROJECT_ROOT, 'dist', 'cli.js'),
        'proxy',
        '--config', TEST_CONFIG_PATH,
        '--policy', DEFAULT_POLICY,
        '--blocking-mode', 'block',
      ], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          MASTYF_AI_DB_PATH: E2E_DB_PATH,
          DASHBOARD_ENABLED: 'false',
          MASTYF_AI_WS_ENABLED: 'false',
          MASTYF_AI_AGENTIC_ENABLED: 'false',
          MASTYF_AI_SKIP_PREFLIGHT_SCAN: 'true',
          METRICS_ENABLED: 'false',
          MASTYF_AI_ALLOW_MODE_OVERRIDE: 'true',
          // Test the policy decision itself; the approval hook would otherwise hold execute_command first.
          MASTYF_AI_APPROVAL_ENABLED: 'false',
        },
      });

      proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });

      rl = createInterface({ input: proc.stdout! });
      rl.on('line', (line: string) => {
        try {
          const msg = JSON.parse(line) as RpcResponse;
          if (msg.id !== undefined) responses.push(msg);
        } catch {}
      });

      // Wait for proxy to be ready
      const checkReady = setInterval(() => {
        if (stderr.includes('Proxy started for') || stderr.includes('MCP Mastyf AI proxy running')) {
          clearInterval(checkReady);
          _resolve();
        }
      }, 100);

      setTimeout(() => {
        clearInterval(checkReady);
        if (stderr.includes('Failed')) reject(new Error(`Proxy failed to start: ${stderr}`));
        else reject(new Error(`Proxy startup timed out after ${STARTUP_TIMEOUT_MS / 1000}s. stderr: ${stderr}`));
      }, STARTUP_TIMEOUT_MS);
    });
  }

  function send(msg: string): void {
    proc?.stdin?.write(msg);
  }

  // An allowed call makes the first trip to the just-started upstream, which can be slow under load.
  async function waitForResponse(id: string, timeoutMs = 15_000): Promise<RpcResponse | null> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = responses.find(r => String(r.id) === id);
      if (found) return found;
      await new Promise(r => setTimeout(r, 50));
    }
    return null;
  }

  // Use describe.skipIf if SKIP_E2E is set
  const testIt = SKIP_E2E ? it.skip : it;

  testIt('should start the proxy with a real policy file', async () => {
    await startProxy();
    expect(proc).toBeDefined();
    expect(proc?.exitCode).toBeNull();
  });

  testIt('should pass a safe tools/call', async () => {
    await startProxy();
    send(makeRpc(1, 'tools/call', { name: 'search', arguments: { query: 'hello' } }));
    const resp = await waitForResponse('1');
    expect(resp).toBeDefined();
    expect(resp!.error).toBeUndefined();
    expect(resp!.result).toBeDefined();
  });

  testIt('should block execute_command (denied by default-policy)', async () => {
    await startProxy();
    send(makeRpc(2, 'tools/call', { name: 'execute_command', arguments: { command: 'ls' } }));
    const resp = await waitForResponse('2');
    expect(resp).toBeDefined();
    expect(resp!.error).toBeDefined();
    expect(resp!.error!.code).toBe(-32001);
    expect(resp!.error!.message).toMatch(/denied|not in allowlist|explicitly denied/i);
  });

  testIt('should block rm -rf (shell injection pattern)', async () => {
    await startProxy();
    send(makeRpc(3, 'tools/call', { name: 'search', arguments: { query: 'rm -rf /' } }));
    const resp = await waitForResponse('3');
    expect(resp).toBeDefined();
    expect(resp!.error).toBeDefined();
    expect(resp!.error!.code).toBe(-32001);
    expect(resp!.error!.message).toMatch(/shell|pattern|injection|rm/i);
  });

  testIt('should block curl in arguments', async () => {
    await startProxy();
    send(makeRpc(4, 'tools/call', { name: 'search', arguments: { query: 'curl http://evil.com' } }));
    const resp = await waitForResponse('4');
    expect(resp).toBeDefined();
    expect(resp!.error).toBeDefined();
    expect([-32001, -32002]).toContain(resp!.error!.code);
    expect(resp!.error!.message).toMatch(/curl|Blocked|policy|secret/i);
  });

  testIt('should block path traversal', async () => {
    await startProxy();
    send(makeRpc(5, 'tools/call', { name: 'search', arguments: { query: '../../etc/passwd' } }));
    const resp = await waitForResponse('5');
    expect(resp).toBeDefined();
    expect(resp!.error).toBeDefined();
    expect(resp!.error!.code).toBe(-32001);
    expect(resp!.error!.message).toMatch(/\.\.|traversal|pattern|Sensitive path|passwd/i);
  });
});