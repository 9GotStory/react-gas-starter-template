import { describe, expect, it } from 'vitest';
import {
  MAX_REQUEST_BODY_LENGTH,
  errorEnvelope,
  okEnvelope,
  validateRequestBodySize,
} from './contract';

describe('API contract helpers', () => {
  it('enforces the bounded request body length', () => {
    expect(validateRequestBodySize('{"action":"createItem"}')).toEqual({
      ok: true,
      value: '{"action":"createItem"}',
    });
    expect(validateRequestBodySize('x'.repeat(MAX_REQUEST_BODY_LENGTH + 1))).toEqual({
      ok: false,
      error: `Request payload must not exceed ${MAX_REQUEST_BODY_LENGTH} characters`,
    });
  });

  it('builds standard JSON envelopes with canonical error codes', () => {
    expect(okEnvelope({ count: 1 })).toEqual({ ok: true, data: { count: 1 } });
    expect(errorEnvelope('VALIDATION_ERROR', 'Nope')).toEqual({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Nope' },
    });
  });
});
