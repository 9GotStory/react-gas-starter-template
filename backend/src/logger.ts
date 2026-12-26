export type LogSeverity = 'INFO' | 'WARN' | 'ERROR';

export type LogValue = string | number | boolean | null;

/**
 * The only context fields a log entry may carry. Anything else is dropped, so request data,
 * tokens, PII, and Spreadsheet IDs cannot reach the logs under a harmless-looking key, and
 * context can never overwrite `severity`, `timestamp`, or `event`. Before adding a field,
 * make sure its values are chosen by the server and never copied from a request.
 */
const LOG_CONTEXT_KEYS = [
  'handler',
  'action',
  'phase',
  'errorCode',
  'errorName',
  'rowCount',
] as const;

export type LogContext = Partial<Record<(typeof LOG_CONTEXT_KEYS)[number], LogValue>>;

function pickAllowedContext(context: LogContext): LogContext {
  const allowed: LogContext = {};
  for (const key of LOG_CONTEXT_KEYS) {
    if (context[key] !== undefined) {
      allowed[key] = context[key];
    }
  }
  return allowed;
}

/**
 * Emits a structured JSON log entry compatible with GAS Cloud Logging (STACKDRIVER).
 * Only `LOG_CONTEXT_KEYS` are serialized: never secrets, tokens, PII, or raw Spreadsheet IDs.
 */
export function logStructured(
  severity: LogSeverity,
  event: string,
  context: LogContext = {},
): void {
  const entry = {
    severity,
    timestamp: new Date().toISOString(),
    event,
    ...pickAllowedContext(context),
  };

  const line = JSON.stringify(entry);
  if (severity === 'ERROR') {
    console.error(line);
  } else if (severity === 'WARN') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, context?: LogContext): void {
  logStructured('INFO', event, context);
}

export function logWarn(event: string, context?: LogContext): void {
  logStructured('WARN', event, context);
}

export function logError(event: string, context?: LogContext): void {
  logStructured('ERROR', event, context);
}

export function getErrorName(err: unknown): string {
  if (err instanceof Error && err.name) {
    return err.name;
  }
  return typeof err;
}
