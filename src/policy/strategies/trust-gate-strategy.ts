/**
 * Block tool calls to servers whose public Mastyf Trust score fails `policy.trust_gate`.
 */
import type { PolicyStrategy } from './types.js';
import { evaluateTrustGate } from '../../utils/trust-gate.js';

export const trustGateStrategy: PolicyStrategy = {
  name: 'trust-gate',
  evaluate({ normalized }, deps) {
    const config = deps.config.policy.trust_gate;
    if (!config) return null;
    const decision = evaluateTrustGate(normalized.serverName, config);
    if (!decision.block) return null;
    return {
      action: deps.resolveAction('block'),
      rule: 'trust-gate',
      reason: decision.reason ?? 'Blocked by trust gate',
    };
  },
};
