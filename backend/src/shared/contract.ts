export const BACKEND_ERROR_CODES = [
  'CONFIG_MISSING',
  'SCHEMA_ERROR',
  'INVALID_JSON',
  'INVALID_ACTION',
  'VALIDATION_ERROR',
  'LOCK_TIMEOUT',
  'INTERNAL_ERROR',
] as const;

export type BackendErrorCode = (typeof BACKEND_ERROR_CODES)[number];

export const MAX_REQUEST_BODY_LENGTH = 16_384;

export type ApiEnvelope<T> =
  { ok: true; data: T } | { ok: false; error: { code: BackendErrorCode; message: string } };

export class SchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaError';
  }
}

export function okEnvelope<T>(data: T): ApiEnvelope<T> {
  return { ok: true, data };
}

export function errorEnvelope(code: BackendErrorCode, message: string): ApiEnvelope<never> {
  return { ok: false, error: { code, message } };
}

/**
 * Validates raw POST request body size before JSON parsing.
 */
export function validateRequestBodySize(
  rawBody: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof rawBody !== 'string') {
    return { ok: false, error: 'Request payload must be a string' };
  }
  if (rawBody.length > MAX_REQUEST_BODY_LENGTH) {
    return {
      ok: false,
      error: `Request payload must not exceed ${MAX_REQUEST_BODY_LENGTH} characters`,
    };
  }
  return { ok: true, value: rawBody };
}
