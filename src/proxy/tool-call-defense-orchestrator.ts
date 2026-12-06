/**
 * ToolCallDefenseOrchestrator — unified Defense Fabric pipeline for all transports.
 *
 * Phases: lifecycle → pre-guard → policy → post-policy (spend + semantic).
 */
import { applyExtensionMeta, checkDataFlow, hasToolCallJudge, judgeToolCall } from '../extensions/index.js';
import { flowSessionKey } from '../policy/session-flow-guard.js';
import { releaseReservedSpend } from '../services/unified-spend-pool.js';
import { clipMatch, layerForPhase, type BlockEvidence } from './block-evidence.js';
import type { IncomingHttpHeaders } from 'http';
import type { PolicyEngine } from '../policy/policy-engine.js';
import type { CallContext, PolicyDecision } from '../policy/policy-types.js';
import type { IDatabase } from '../database/database-interface.js';
import type { AgentIdentity } from '../auth/auth-types.js';
import { applyGeoToCallContext } from '../utils/request-geo-context.js';
import { auditPolicyDecision } from './audit-policy-decision.js';
import { notifyToolBlock } from '../alerting/notify-tool-block.js';
import { StructuredLogger } from '../utils/structured-logger.js';
import * as Metrics from '../utils/metrics.js';
import {
  runToolCallPreForwardGuard,
  type ToolCallPreGuardResult,
} from './tool-call-pre-guard.js';
import {
  isPostPolicyGateBlock,
  runPostPolicyAllowGates,
  type PostPolicyAllowGateOutcome,
} from './proxy-post-allow-gates.js';
import { runLifecycleAssuranceGates } from './lifecycle-assurance-gates.js';
import type { ToolFingerprintState } from './tool-fingerprint.js';
import { ToolCallHookRegistry } from '../policy/tool-call-hooks.js';
import { getPersistenceStore } from '../utils/persistence-store.js';
import { learningMode } from '../policy/learning-mode.js';
import type { HookContext } from '../policy/tool-call-hooks.js';
import { recursiveUnwrap } from '../scanners/recursive-arg-unwrap.js';

export interface ToolCallDefenseInput {
  serverName: string;
  toolName: string;
  arguments?: Record<string, unknown>;
  requestId: string;
  requestTokens: number;
  tenantId: string;
  timestamp?: string;
  agentIdentity?: AgentIdentity;
  headers?: IncomingHttpHeaders | Record<string, string | string[] | undefined>;
  meta?: Record<string, unknown>;
  mcpSessionId?: string;
  agentId?: string;
  idempotencyKey?: string;
  /** Set by the stdio proxy only, never from client input. */
  localStdio?: boolean;
}

export type ToolCallDefenseBlocked = {
  allowed: false;
  phase: 'lifecycle' | 'pre-guard' | 'hooks' | 'policy' | 'semantic' | 'spend';
  code: number;
  rule: string;
  reason: string;
  /** The layer that blocked, and what it matched when it matched literal text. */
  evidence: BlockEvidence;
  httpStatus?: number;
  preGuard?: Extract<ToolCallPreGuardResult, { blocked: true }>;
};

export type ToolCallDefenseAllowed = {
  allowed: true;
  arguments: Record<string, unknown> | undefined;
  context: CallContext;
  decision: PolicyDecision;
  spendReservationId?: string;
  gateOutcome: PostPolicyAllowGateOutcome | null;
};

export type ToolCallDefenseResult = ToolCallDefenseBlocked | ToolCallDefenseAllowed;

export interface ToolCallDefenseDeps {
  policyEngine: PolicyEngine;
  db?: IDatabase;
  rugPullState?: ToolFingerprintState;
  /** When set, replaces policyEngine.evaluateAsync (e.g. pinned policy eval on stdio). */
  evaluatePolicy?: (context: CallContext) => Promise<PolicyDecision>;
  /** When false, skip notifyToolBlock / metrics (caller handles). Default true. */
  emitBlockTelemetry?: boolean;
  /** Hook registry for pre/post tool-call hooks. */
  hookRegistry?: ToolCallHookRegistry;
}

export const globalHookRegistry = new ToolCallHookRegistry();

function policyHttpStatus(decision: PolicyDecision): number {
  const rateLimited =
    /rate\s*limit/i.test(decision.reason || '') ||
    /rate/i.test(decision.rule || '');
  return rateLimited ? 429 : 403;
}

export async function evaluateToolCallDefense(
  input: ToolCallDefenseInput,
  deps: ToolCallDefenseDeps,
): Promise<ToolCallDefenseResult> {
  const emitTelemetry = deps.emitBlockTelemetry !== false;
  const timestamp = input.timestamp ?? new Date().toISOString();

  const lifecycle = await runLifecycleAssuranceGates({
    serverName: input.serverName,
    toolName: input.toolName,
    tenantId: input.tenantId,
    rugPullState: deps.rugPullState,
    db: deps.db,
  });
  if (lifecycle.block) {
    if (emitTelemetry) {
      StructuredLogger.logBlocked({
        event: 'tool_blocked',
        requestId: input.requestId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: lifecycle.reason ?? 'lifecycle gate',
        rule: lifecycle.rule ?? lifecycle.phase ?? 'lifecycle',
      });
      Metrics.recordProxyBlock(
        {
          server_name: input.serverName,
          block_reason: lifecycle.phase ?? 'lifecycle',
          rule: lifecycle.rule ?? 'lifecycle',
          tenant_id: input.tenantId,
        },
      );
    }
    return {
      allowed: false,
      phase: 'lifecycle',
      code: lifecycle.code ?? -32001,
      rule: lifecycle.rule ?? 'lifecycle-gate',
      reason: lifecycle.reason ?? 'Blocked by lifecycle assurance',
      evidence: { layer: 'lifecycle' },
      httpStatus: 403,
    };
  }

  const preGuard = await runToolCallPreForwardGuard(
    input.serverName,
    input.toolName,
    input.arguments,
    input.requestId,
    {
      localStdio: input.localStdio,
      agentId: input.agentId,
      mcpSessionId: input.mcpSessionId,
      meta: input.meta,
      headers: input.headers,
    },
  );
  if (preGuard.blocked) {
    if (emitTelemetry) {
      StructuredLogger.logBlocked({
        event: 'tool_blocked',
        requestId: input.requestId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: preGuard.message,
        rule: 'payload_or_agentic',
      });
    }
    return {
      allowed: false,
      phase: 'pre-guard',
      code: preGuard.code,
      rule: 'payload_or_agentic',
      reason: preGuard.message,
      evidence: preGuard.evidence ?? { layer: 'injection-scan' },
      httpStatus: 403,
      preGuard,
    };
  }

  const requestArguments = preGuard.arguments ?? input.arguments;

  const hookRegistry = deps.hookRegistry ?? globalHookRegistry;
  const hookCtx: HookContext = {
    tool: { serverName: input.serverName, toolName: input.toolName, arguments: requestArguments ?? {}, requestId: input.requestId, identity: input.agentIdentity, tenantId: input.tenantId },
    identity: input.agentIdentity,
    tenantId: input.tenantId,
    timestamp,
    hookState: new Map(),
  };
  const hookResult = await hookRegistry.runBeforeHooks(hookCtx);
  if (!hookResult.allowed) {
    return {
      allowed: false,
      phase: 'hooks',
      code: -32001,
      rule: 'hook-before',
      reason: hookResult.reason ?? 'Blocked by tool-call hook',
      evidence: {
        layer: 'hooks',
        ...(hookResult.match ? { match: clipMatch(hookResult.match) } : {}),
        ...(hookResult.field ? { field: hookResult.field } : {}),
      },
      httpStatus: 403,
    };
  }
  const effectiveArgs = hookResult.args ?? requestArguments;
  const unwrapInfo = recursiveUnwrap(effectiveArgs);
  // Merge flattened keys so policy engine can match nested attributes like arguments.payload or inner paths
  const enrichedArgs = {
    ...(effectiveArgs ?? {}),
    ...unwrapInfo.flattenedArgs,
  };

  const flowBlock = checkDataFlow({
    sessionKey: `${input.tenantId || 'default'}:${input.serverName}`,
    toolName: input.toolName,
    args: effectiveArgs,
  });

  if (flowBlock) {
    const violationReason = flowBlock.reason;

    if (emitTelemetry) {
      StructuredLogger.logBlocked({
        event: 'tool_blocked',
        requestId: input.requestId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: violationReason,
        rule: flowBlock.rule,
      });
      Metrics.recordProxyBlock({
        server_name: input.serverName,
        block_reason: 'data_flow',
        rule: flowBlock.rule,
        tenant_id: input.tenantId,
      });
    }

    return {
      allowed: false,
      phase: 'policy',
      code: -32001,
      rule: flowBlock.rule,
      reason: violationReason,
      evidence: { layer: 'policy' },
      httpStatus: 403,
    };
  }

  const context: CallContext = applyGeoToCallContext({
    serverName: input.serverName,
    toolName: input.toolName,
    arguments: enrichedArgs,
    requestId: input.requestId,
    requestTokens: input.requestTokens,
    timestamp,
    tenantId: input.tenantId,
    agentIdentity: input.agentIdentity,
    idempotencyKey: input.idempotencyKey,
    sessionId: input.mcpSessionId,
    localStdio: input.localStdio,
  }, input.headers);

  const decision = deps.evaluatePolicy
    ? await deps.evaluatePolicy(context)
    : await deps.policyEngine.evaluateAsync(context);
  auditPolicyDecision(input.requestId, input.serverName, input.toolName, decision, context);

  const policyMode = deps.policyEngine.getMode();
  const shouldDeny =
    decision.action === 'block' ||
    (decision.action === 'flag' && policyMode === 'block');

  if (shouldDeny) {
    if (emitTelemetry) {
      notifyToolBlock({
        serverName: input.serverName,
        toolName: input.toolName,
        rule: decision.rule,
        reason: decision.reason,
        requestId: input.requestId,
        anomalyScore: 0.95,
      });
      StructuredLogger.logBlocked({
        event: 'tool_blocked',
        requestId: input.requestId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: decision.reason,
        rule: decision.rule,
      });
      Metrics.recordProxyBlock(
        {
          server_name: input.serverName,
          block_reason: `policy:${decision.rule}`,
          rule: decision.rule,
          tenant_id: input.tenantId,
        },
      );
      Metrics.requestsTotal.inc({
        server_name: input.serverName,
        decision: 'block',
        authn_success: 'true',
      });
    }
    try {
      const rule = decision.rule;
      const reason = decision.reason || '';
      const isHighConfidence =
        rule.includes('deny-dangerous-tools') ||
        rule.includes('semantic-url-guard') ||
        rule.includes('semantic-sql-guard') ||
        rule.includes('block-encoding-evasion') ||
        rule.includes('request-prompt-injection') ||
        (reason.includes('prompt injection') && reason.includes('critical')) ||
        (reason.includes('Blocked private/metadata IP'));
      const store = getPersistenceStore();
      const highFpRules = store.getHighFalsePositiveRules ? store.getHighFalsePositiveRules(3) : [];
      const actuallyHighConfidence = isHighConfidence && !highFpRules.includes(rule);
      try { store.appendAuditEntry('tool_blocked', { server: input.serverName, tool: input.toolName, rule: decision.rule, reason: decision.reason, requestId: String(input.requestId) }); } catch {}
      const id = store.addCorpusEntry({
        tool: input.toolName,
        args: JSON.stringify(input.arguments || {}),
        expectedAction: 'block',
        category: decision.rule,
        description: `Blocked: ${decision.reason.slice(0, 80)}`,
        blockRule: decision.rule,
      });
      if (actuallyHighConfidence && id) {
        store.verifyCorpusEntry(id);
      }
    } catch { /* best-effort */ }
    return {
      allowed: false,
      phase: 'policy',
      code: -32001,
      rule: decision.rule,
      reason: decision.reason,
      evidence: decision.evidence ?? { layer: 'policy' },
      httpStatus: policyHttpStatus(decision),
    };
  }

  applyExtensionMeta(context, input.meta);
  const gateOutcome = await runPostPolicyAllowGates(context, decision, input.serverName);
  if (isPostPolicyGateBlock(gateOutcome)) {
    if (emitTelemetry) {
      StructuredLogger.logBlocked({
        event: 'tool_blocked',
        requestId: input.requestId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: gateOutcome.reason,
        rule: gateOutcome.rule ?? 'semantic_gate',
      });
    }
    const gatePhase = gateOutcome.rule === 'unified-spend-pool' || gateOutcome.rule?.includes('budget')
      ? 'spend'
      : 'semantic';
    return {
      allowed: false,
      phase: gatePhase,
      code: -32001,
      rule: gateOutcome.rule ?? 'semantic_gate',
      reason: gateOutcome.reason,
      evidence: { layer: layerForPhase(gatePhase) },
      httpStatus: 403,
    };
  }

  const spendReservationId =
    gateOutcome && 'allowed' in gateOutcome ? gateOutcome.spendReservationId : undefined;

  // Last: a final judgement from an extension (Foresight-L when its key is set), after every local
  // layer has allowed the call.
  if (hasToolCallJudge()) {
    const desc = input.meta?.['toolDescription'];
    const judged = await judgeToolCall({
      sessionKey: input.mcpSessionId || flowSessionKey(context),
      serverName: input.serverName,
      toolName: input.toolName,
      arguments: requestArguments,
      toolDescription: typeof desc === 'string' ? desc : undefined,
    });
    if (judged) {
      try { await releaseReservedSpend(spendReservationId); } catch { /* best effort */ }
      if (emitTelemetry) {
        StructuredLogger.logBlocked({
          event: 'tool_blocked',
          requestId: input.requestId,
          serverName: input.serverName,
          toolName: input.toolName,
          reason: judged.reason,
          rule: judged.rule,
        });
        Metrics.recordProxyBlock({ server_name: input.serverName, block_reason: 'extension_judge', rule: judged.rule, tenant_id: input.tenantId });
      }
      try { getPersistenceStore()?.appendAuditEntry('tool_blocked', { server: input.serverName, tool: input.toolName, rule: judged.rule, reason: judged.reason, requestId: String(input.requestId) }); } catch {}
      return {
        allowed: false,
        phase: 'semantic',
        code: -32001,
        rule: judged.rule,
        reason: judged.reason,
        evidence: { layer: layerForPhase('semantic') },
        httpStatus: 403,
      };
    }
  }

  try { if (requestArguments) learningMode.recordAllowedCall(input.toolName, requestArguments); } catch {}

  return {
    allowed: true,
    arguments: requestArguments,
    context,
    decision,
    spendReservationId,
    gateOutcome,
  };
}
