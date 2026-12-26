import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getErrorName, logError, logInfo, logWarn, type LogContext } from './logger';

describe('structured GAS logger', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits structured JSON entries routed by severity', () => {
    logInfo('gas.info', { handler: 'doGet', rowCount: 2 });
    logWarn('gas.warn', { handler: 'doPost', errorCode: 'LOCK_TIMEOUT' });
    logError('gas.error', { handler: 'doPost', errorCode: 'INTERNAL_ERROR' });

    const info = JSON.parse(String(vi.mocked(console.log).mock.calls[0][0])) as Record<
      string,
      unknown
    >;
    const warn = JSON.parse(String(vi.mocked(console.warn).mock.calls[0][0])) as Record<
      string,
      unknown
    >;
    const error = JSON.parse(String(vi.mocked(console.error).mock.calls[0][0])) as Record<
      string,
      unknown
    >;

    expect(info).toMatchObject({
      severity: 'INFO',
      event: 'gas.info',
      handler: 'doGet',
      rowCount: 2,
    });
    expect(warn).toMatchObject({
      severity: 'WARN',
      event: 'gas.warn',
      handler: 'doPost',
      errorCode: 'LOCK_TIMEOUT',
    });
    expect(error).toMatchObject({
      severity: 'ERROR',
      event: 'gas.error',
      handler: 'doPost',
      errorCode: 'INTERNAL_ERROR',
    });
    expect(typeof info.timestamp).toBe('string');
  });

  it('drops every key outside the allowlist, so secrets, tokens, PII, and Spreadsheet IDs never reach the log', () => {
    logError('gas.request.error', {
      handler: 'doPost',
      errorCode: 'INTERNAL_ERROR',
      spreadsheetId: 'sheet-secret-1',
      spreadsheet_id: 'sheet-secret-2',
      token: 'bearer-xyz',
      apiSecret: 's3cr3t',
      api_key: 'key-123',
      email: 'alice@example.com',
      payload: 'private',
      note: 'bob@example.com',
    } as LogContext);

    const raw = String(vi.mocked(console.error).mock.calls[0][0]);
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    expect(parsed).toMatchObject({
      severity: 'ERROR',
      event: 'gas.request.error',
      handler: 'doPost',
      errorCode: 'INTERNAL_ERROR',
    });
    expect(raw).not.toContain('sheet-secret-1');
    expect(raw).not.toContain('sheet-secret-2');
    expect(raw).not.toContain('bearer-xyz');
    expect(raw).not.toContain('s3cr3t');
    expect(raw).not.toContain('key-123');
    expect(raw).not.toContain('alice@example.com');
    expect(raw).not.toContain('private');
    expect(raw).not.toContain('bob@example.com');
  });

  it('never lets context overwrite the severity, timestamp, or event of an entry', () => {
    logError('gas.request.error', {
      handler: 'doPost',
      severity: 'INFO',
      timestamp: 'forged',
      event: 'gas.item.created',
    } as LogContext);

    const entry = JSON.parse(String(vi.mocked(console.error).mock.calls[0][0])) as Record<
      string,
      unknown
    >;
    expect(entry).toMatchObject({ severity: 'ERROR', event: 'gas.request.error' });
    expect(entry.timestamp).not.toBe('forged');
  });

  it('extracts safe error names without reading exception messages', () => {
    expect(getErrorName(new TypeError('sensitive detail'))).toBe('TypeError');
    expect(getErrorName('raw string error')).toBe('string');
  });
});
