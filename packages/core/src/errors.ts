export type ErrorCategory =
  | 'auth'
  | 'rate_limit'
  | 'context_length'
  | 'content_policy'
  | 'network'
  | 'validation'
  | 'policy_denied'
  | 'timeout'
  | 'cancelled'
  | 'not_found'
  | 'unknown';

export interface BeaconErrorOptions {
  code: string;
  category: ErrorCategory;
  message: string;
  fixHint: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
  cause?: unknown;
}

/**
 * Base structured error for all Breefer Beacon packages.
 * Every error includes what failed (message), why (category/code), and what to do next (fixHint).
 */
export class BeaconError extends Error {
  public readonly code: string;
  public readonly category: ErrorCategory;
  public readonly retryable: boolean;
  public readonly fixHint: string;
  public readonly details: Record<string, unknown> | undefined;

  constructor(options: BeaconErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'BeaconError';
    this.code = options.code;
    this.category = options.category;
    this.retryable = options.retryable ?? false;
    this.fixHint = options.fixHint;
    this.details = options.details;
  }

  public toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      category: this.category,
      message: this.message,
      fixHint: this.fixHint,
      retryable: this.retryable,
      details: this.details,
    };
  }
}

export function isBeaconError(err: unknown): err is BeaconError {
  return err instanceof BeaconError;
}

export function toBeaconError(
  err: unknown,
  fallbackHint = 'Check logs with the correlation ID.',
): BeaconError {
  if (err instanceof BeaconError) {
    return err;
  }
  if (err instanceof Error) {
    return new BeaconError({
      code: 'INTERNAL_ERROR',
      category: 'unknown',
      message: err.message,
      fixHint: fallbackHint,
      retryable: false,
      cause: err,
    });
  }
  return new BeaconError({
    code: 'UNKNOWN_ERROR',
    category: 'unknown',
    message: typeof err === 'string' ? err : 'An unexpected non-error value was thrown.',
    fixHint: fallbackHint,
    retryable: false,
  });
}
