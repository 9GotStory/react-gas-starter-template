import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockGasHarness, type MockGasHarness } from '../test/mockGasHarness';
import { makeGetEvent, makePostEvent, parseOutput } from '../test/webAppEvents';
import { doGet, doPost } from './main';
import { MAX_REQUEST_BODY_LENGTH } from './shared/contract';

function postListItems(): unknown {
  return parseOutput(doPost(makePostEvent(JSON.stringify({ action: 'listItems' }))));
}

describe('GAS backend entrypoints (doGet & doPost)', () => {
  let harness: MockGasHarness;

  beforeEach(() => {
    harness = createMockGasHarness();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('SPREADSHEET_ID configuration (ADR-0002)', () => {
    it('returns CONFIG_MISSING on listItems without calling getActiveSpreadsheet or acquiring lock', () => {
      const response = postListItems();

      expect(response).toEqual({
        ok: false,
        error: {
          code: 'CONFIG_MISSING',
          message: 'SPREADSHEET_ID is not configured',
        },
      });
      expect(harness.operations).not.toContain('spreadsheet:getActiveSpreadsheet');
      expect(harness.operations.some((op) => op.startsWith('spreadsheet:openById'))).toBe(false);
      expect(harness.operations.some((op) => op.startsWith('lock:'))).toBe(false);
    });

    it('returns CONFIG_MISSING on doPost when SPREADSHEET_ID is blank without acquiring lock', () => {
      harness.setProperty('SPREADSHEET_ID', '   ');
      const response = parseOutput(
        doPost(
          makePostEvent(
            JSON.stringify({ action: 'createItem', payload: { code: '001', name: 'A' } }),
          ),
        ),
      );

      expect(response).toEqual({
        ok: false,
        error: {
          code: 'CONFIG_MISSING',
          message: 'SPREADSHEET_ID is not configured',
        },
      });
      expect(harness.operations).not.toContain('spreadsheet:getActiveSpreadsheet');
      expect(harness.operations.some((op) => op.startsWith('lock:'))).toBe(false);
    });
  });

  describe('doGet Public Reads (ADR-0009)', () => {
    it('answers ping without touching Script Properties, Sheets, or LockService', () => {
      harness.setProperty('SPREADSHEET_ID', 'sheet-test-id');
      const scriptProperties = vi.spyOn(PropertiesService, 'getScriptProperties');

      expect(parseOutput(doGet(makeGetEvent('ping')))).toEqual({
        ok: true,
        data: { status: 'ok' },
      });
      expect(scriptProperties).not.toHaveBeenCalled();
      expect(harness.operations).toEqual([]);
    });

    it('answers ping even when SPREADSHEET_ID is not configured', () => {
      expect(parseOutput(doGet(makeGetEvent('ping')))).toEqual({
        ok: true,
        data: { status: 'ok' },
      });
    });

    it('rejects every other GET action, including listItems, without reading any data', () => {
      harness.setProperty('SPREADSHEET_ID', 'sheet-test-id');
      harness.seedSheet('Items', [
        ['id', 'code', 'name', 'createdAt'],
        ['id-1', '00123', 'Widget', 'now'],
      ]);

      const scriptProperties = vi.spyOn(PropertiesService, 'getScriptProperties');

      for (const action of ['listItems', 'createItem', 'deleteAll', undefined]) {
        expect(parseOutput(doGet(makeGetEvent(action)))).toEqual({
          ok: false,
          error: { code: 'INVALID_ACTION', message: 'Unsupported GET action' },
        });
      }
      expect(scriptProperties).not.toHaveBeenCalled();
      expect(harness.operations).toEqual([]);
    });
  });

  describe('doPost request validation and action whitelist', () => {
    beforeEach(() => {
      harness.setProperty('SPREADSHEET_ID', 'sheet-test-id');
    });

    it('rejects malformed JSON, unsupported actions, and over-length bodies with canonical errors', () => {
      expect(parseOutput(doPost(makePostEvent('{bad json')))).toEqual({
        ok: false,
        error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON' },
      });

      expect(parseOutput(doPost(makePostEvent(JSON.stringify({ action: 'unknown' }))))).toEqual({
        ok: false,
        error: { code: 'INVALID_ACTION', message: 'Unsupported POST action' },
      });

      expect(parseOutput(doPost(makePostEvent('a'.repeat(MAX_REQUEST_BODY_LENGTH + 1))))).toEqual({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Request payload must not exceed ${MAX_REQUEST_BODY_LENGTH} characters`,
        },
      });

      expect(harness.operations).toEqual([]);
    });

    it('accepts only own whitelisted action names and rejects inherited object keys and non-object bodies', () => {
      harness.setProperty('SPREADSHEET_ID', 'sheet-test-id');
      const scriptProperties = vi.spyOn(PropertiesService, 'getScriptProperties');

      const inheritedOrInvalidActions = [
        'constructor',
        'toString',
        'hasOwnProperty',
        'valueOf',
        '__proto__',
        'LISTITEMS',
        ' listItems',
        '',
        0,
        null,
        ['listItems'],
        { name: 'listItems' },
      ];
      for (const action of inheritedOrInvalidActions) {
        expect(parseOutput(doPost(makePostEvent(JSON.stringify({ action }))))).toEqual({
          ok: false,
          error: { code: 'INVALID_ACTION', message: 'Unsupported POST action' },
        });
      }

      for (const body of ['null', '[]', '"listItems"', '42', 'true', '{}']) {
        expect(parseOutput(doPost(makePostEvent(body)))).toEqual({
          ok: false,
          error: { code: 'INVALID_ACTION', message: 'Unsupported POST action' },
        });
      }

      // Rejected before any configuration, Sheet, or lock access
      expect(scriptProperties).not.toHaveBeenCalled();
      expect(harness.operations).toEqual([]);
      expect(vi.mocked(console.error)).not.toHaveBeenCalled();
    });

    it('logs every refused request once with its code, never with caller-supplied content', () => {
      harness.setProperty('SPREADSHEET_ID', 'sheet-test-id');
      const marker = 'caller-supplied-marker';
      const createItem = (payload: unknown) => JSON.stringify({ action: 'createItem', payload });

      const refused: [() => unknown, Record<string, string>][] = [
        [
          () => doGet(makeGetEvent(marker)),
          { handler: 'doGet', action: 'unknown', errorCode: 'INVALID_ACTION' },
        ],
        [
          () => doPost(makePostEvent(marker.repeat(MAX_REQUEST_BODY_LENGTH))),
          { handler: 'doPost', action: 'unknown', errorCode: 'VALIDATION_ERROR' },
        ],
        [
          () => doPost(makePostEvent(`{${marker}`)),
          { handler: 'doPost', action: 'unknown', errorCode: 'INVALID_JSON' },
        ],
        [
          () => doPost(makePostEvent(JSON.stringify([marker]))),
          { handler: 'doPost', action: 'unknown', errorCode: 'INVALID_ACTION' },
        ],
        [
          () => doPost(makePostEvent(JSON.stringify({ action: marker, token: marker }))),
          { handler: 'doPost', action: 'unknown', errorCode: 'INVALID_ACTION' },
        ],
        [
          () => doPost(makePostEvent(createItem({ code: marker, name: '' }))),
          { handler: 'doPost', action: 'createItem', errorCode: 'VALIDATION_ERROR' },
        ],
      ];

      const warnSpy = vi.mocked(console.warn);
      for (const [send, expected] of refused) {
        warnSpy.mockClear();
        send();

        expect(warnSpy).toHaveBeenCalledTimes(1);
        const line = String(warnSpy.mock.calls[0][0]);
        expect(JSON.parse(line)).toMatchObject({
          severity: 'WARN',
          event: 'gas.request.rejected',
          ...expected,
        });
        expect(line).not.toContain(marker);
      }
    });
  });
});
