import type { ModelPolicyConfig, ModelPolicyRule, PolicyEvaluationResult } from '@breefer/core';

function matchesWildcard(pattern: string, value: string): boolean {
  if (pattern === '*') {
    return true;
  }
  if (pattern.endsWith('*')) {
    return value.startsWith(pattern.slice(0, -1));
  }
  return pattern === value;
}

function ruleMatches(
  rule: ModelPolicyRule,
  target: { provider: string; model: string; workflowId: string },
): boolean {
  if (!matchesWildcard(rule.provider, target.provider)) {
    return false;
  }
  if (!matchesWildcard(rule.model, target.model)) {
    return false;
  }
  if (rule.workflowId && rule.workflowId !== '*' && rule.workflowId !== target.workflowId) {
    return false;
  }
  return true;
}

/**
 * Evaluates workspace model policy.
 * Explicit deny rules always take precedence over allow rules.
 */
export function evaluateModelPolicy(
  policy: ModelPolicyConfig,
  target: { provider: string; model: string; workflowId: string },
): PolicyEvaluationResult {
  const matching = policy.rules.filter((r) => ruleMatches(r, target));
  const denyRule = matching.find((r) => r.effect === 'deny');
  if (denyRule) {
    return {
      allowed: false,
      ruleId: denyRule.id,
      reason: denyRule.reason || 'Disabled by workspace policy',
    };
  }

  const allowRule = matching.find((r) => r.effect === 'allow');
  if (allowRule) {
    return {
      allowed: true,
      ruleId: allowRule.id,
      reason: allowRule.reason || 'Allowed by workspace policy',
    };
  }

  return {
    allowed: policy.defaultAction === 'allow',
    ruleId: 'default-action',
    reason:
      policy.defaultAction === 'allow'
        ? 'Allowed by default workspace policy'
        : 'Disabled by workspace default deny policy',
  };
}
