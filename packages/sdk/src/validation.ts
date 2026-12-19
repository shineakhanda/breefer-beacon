import { BeaconError } from '@breefer/core';
import type { ParameterDefinition } from './contracts.js';

export function resolveParametersWithDefaults(
  schema: readonly ParameterDefinition[],
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...raw };
  for (const field of schema) {
    if (resolved[field.name] === undefined && field.defaultValue !== undefined) {
      resolved[field.name] = field.defaultValue;
    }
  }
  return resolved;
}

export function validateNodeParameters(
  nodeId: string,
  schema: readonly ParameterDefinition[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const resolved = resolveParametersWithDefaults(schema, values);

  for (const field of schema) {
    const val = resolved[field.name];
    const isMissing = val === undefined || val === null || val === '';

    if (field.required && isMissing) {
      throw new BeaconError({
        code: 'MISSING_REQUIRED_PARAMETER',
        category: 'validation',
        message: `Node "${nodeId}" is missing required parameter "${field.label}" (${field.name}).`,
        fixHint: `Provide a value for "${field.label}" in the node configuration panel.`,
        details: { nodeId, field: field.name },
      });
    }

    if (isMissing) {
      continue;
    }

    if (field.type === 'number') {
      const num = typeof val === 'number' ? val : Number(val);
      if (Number.isNaN(num)) {
        throw new BeaconError({
          code: 'INVALID_PARAMETER_TYPE',
          category: 'validation',
          message: `Parameter "${field.label}" must be a valid number.`,
          fixHint: `Enter a numeric value for "${field.label}".`,
          details: { nodeId, field: field.name },
        });
      }
      if (field.validation?.min !== undefined && num < field.validation.min) {
        throw new BeaconError({
          code: 'PARAMETER_OUT_OF_RANGE',
          category: 'validation',
          message: `Parameter "${field.label}" (${num}) must be >= ${field.validation.min}.`,
          fixHint: `Increase "${field.label}" to at least ${field.validation.min}.`,
          details: { nodeId, field: field.name },
        });
      }
      if (field.validation?.max !== undefined && num > field.validation.max) {
        throw new BeaconError({
          code: 'PARAMETER_OUT_OF_RANGE',
          category: 'validation',
          message: `Parameter "${field.label}" (${num}) must be <= ${field.validation.max}.`,
          fixHint: `Reduce "${field.label}" to at most ${field.validation.max}.`,
          details: { nodeId, field: field.name },
        });
      }
      resolved[field.name] = num;
    }

    if (field.type === 'string' || field.type === 'textarea' || field.type === 'model') {
      if (typeof val !== 'string') {
        throw new BeaconError({
          code: 'INVALID_PARAMETER_TYPE',
          category: 'validation',
          message: `Parameter "${field.label}" must be a string.`,
          fixHint: `Provide text for "${field.label}".`,
          details: { nodeId, field: field.name },
        });
      }
      if (field.validation?.minLength !== undefined && val.length < field.validation.minLength) {
        throw new BeaconError({
          code: 'PARAMETER_TOO_SHORT',
          category: 'validation',
          message: `Parameter "${field.label}" must be at least ${field.validation.minLength} characters.`,
          fixHint: `Provide a longer value for "${field.label}".`,
          details: { nodeId, field: field.name },
        });
      }
      if (field.validation?.pattern) {
        const regex = new RegExp(field.validation.pattern);
        if (!regex.test(val)) {
          throw new BeaconError({
            code: 'PARAMETER_PATTERN_MISMATCH',
            category: 'validation',
            message: `Parameter "${field.label}" does not match expected format.`,
            fixHint: `Check the format of "${field.label}" against ${field.validation.pattern}.`,
            details: { nodeId, field: field.name },
          });
        }
      }
    }

    if (field.type === 'select' && field.options && field.options.length > 0) {
      const allowedValues = new Set(field.options.map((o) => o.value));
      const strVal =
        typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean'
          ? String(val)
          : '';
      if (!allowedValues.has(strVal)) {
        throw new BeaconError({
          code: 'INVALID_SELECT_OPTION',
          category: 'validation',
          message: `Parameter "${field.label}" has unsupported option "${strVal}".`,
          fixHint: `Choose one of: ${Array.from(allowedValues).join(', ')}.`,
          details: { nodeId, field: field.name },
        });
      }
    }

    if (field.type === 'json') {
      if (typeof val === 'string') {
        try {
          resolved[field.name] = JSON.parse(val) as unknown;
        } catch (err) {
          throw new BeaconError({
            code: 'INVALID_JSON_PARAMETER',
            category: 'validation',
            message: `Parameter "${field.label}" contains invalid JSON.`,
            fixHint: `Fix the JSON syntax in "${field.label}".`,
            details: { nodeId, field: field.name },
            cause: err,
          });
        }
      } else if (typeof val !== 'object') {
        throw new BeaconError({
          code: 'INVALID_JSON_PARAMETER',
          category: 'validation',
          message: `Parameter "${field.label}" must be a JSON object or array.`,
          fixHint: `Provide valid JSON for "${field.label}".`,
          details: { nodeId, field: field.name },
        });
      }
    }
  }

  return resolved;
}
