import { redactSecrets } from './redactor.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  service: string;
  correlationId?: string;
  workflowId?: string;
  runId?: string;
  nodeId?: string;
}

export interface Logger {
  child(extra: Partial<LogContext>): Logger;
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export function createLogger(
  baseContext: LogContext,
  options: {
    sink?: (line: string) => void;
    secrets?: () => readonly string[];
    minLevel?: LogLevel;
  } = {},
): Logger {
  const levels: Record<LogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
  };
  const minRank = levels[options.minLevel ?? 'info'];
  const sink =
    options.sink ??
    ((line: string) => {
      process.stdout.write(`${line}\n`);
    });

  const emit = (level: LogLevel, message: string, fields?: Record<string, unknown>): void => {
    if (levels[level] < minRank) {
      return;
    }
    const secrets = options.secrets ? options.secrets() : [];
    const entry = redactSecrets(
      {
        timestamp: new Date().toISOString(),
        level,
        message,
        ...baseContext,
        ...(fields ?? {}),
      },
      secrets,
    );
    sink(JSON.stringify(entry));
  };

  return {
    child(extra: Partial<LogContext>): Logger {
      return createLogger({ ...baseContext, ...extra }, options);
    },
    debug(message: string, fields?: Record<string, unknown>): void {
      emit('debug', message, fields);
    },
    info(message: string, fields?: Record<string, unknown>): void {
      emit('info', message, fields);
    },
    warn(message: string, fields?: Record<string, unknown>): void {
      emit('warn', message, fields);
    },
    error(message: string, fields?: Record<string, unknown>): void {
      emit('error', message, fields);
    },
  };
}
