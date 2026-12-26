import { getErrorName, logError, logInfo, logWarn } from './logger';
import {
  ITEMS_HEADERS,
  SchemaError,
  buildColumnMap,
  buildItemRow,
  errorEnvelope,
  isBlankCell,
  mapRowsToItems,
  okEnvelope,
  validateBatchWriteRows,
  validateCreateItemPayload,
  validateRequestBodySize,
  type ApiEnvelope,
  type BackendErrorCode,
  type ItemRecord,
} from './sheetsLogic';

const SHEET_NAME = 'Items';
const LOCK_TIMEOUT_MS = 10_000;
const INTERNAL_ERROR_MESSAGE = 'An internal server error occurred';

/** Tracks the current step of a request so unexpected errors log where they happened. */
interface RequestTrace {
  phase: string;
}

/**
 * Resolves `SPREADSHEET_ID` strictly from Script Properties (ADR-0002).
 * Returns `null` when unset so callers fail closed with `CONFIG_MISSING`
 * without falling back to `SpreadsheetApp.getActiveSpreadsheet()`.
 */
function getRequiredSpreadsheetId(): string | null {
  const raw = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
}

function isSheetEffectivelyEmpty(sheet: GoogleAppsScript.Spreadsheet.Sheet): boolean {
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow === 0 || lastColumn === 0) {
    return true;
  }
  if (lastRow === 1) {
    const firstRow = sheet.getRange(1, 1, 1, lastColumn).getValues()[0] ?? [];
    return firstRow.every(isBlankCell);
  }
  return false;
}

/**
 * Ensures the `Items` sheet and its header row exist.
 * Must only be invoked from write paths inside `LockService.getScriptLock()`.
 */
function getOrCreateItemsSheet(
  ss: GoogleAppsScript.Spreadsheet.Spreadsheet,
): GoogleAppsScript.Spreadsheet.Sheet {
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (isSheetEffectivelyEmpty(sheet)) {
    const headerRange = sheet.getRange(1, 1, 1, ITEMS_HEADERS.length);
    headerRange.setNumberFormat('@');
    headerRange.setValues([[...ITEMS_HEADERS]]);
  }

  return sheet;
}

function jsonResponse<T>(payload: ApiEnvelope<T>): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/**
 * Answers a request refused before any work was done, and records that it happened.
 * Logs only the canonical code and a whitelisted action name (`unknown` otherwise),
 * never the caller-supplied action, message, or body.
 */
function rejectRequest(
  handler: 'doGet' | 'doPost',
  action: string,
  errorCode: BackendErrorCode,
  message: string,
): GoogleAppsScript.Content.TextOutput {
  logWarn('gas.request.rejected', { handler, action, errorCode });
  return jsonResponse(errorEnvelope(errorCode, message));
}

function missingConfigResponse(action: string): GoogleAppsScript.Content.TextOutput {
  logWarn('gas.config.missing', {
    handler: 'doPost',
    action,
    errorCode: 'CONFIG_MISSING',
  });
  return jsonResponse(errorEnvelope('CONFIG_MISSING', 'SPREADSHEET_ID is not configured'));
}

function handleUnexpectedError(
  action: string,
  phase: string,
  err: unknown,
): GoogleAppsScript.Content.TextOutput {
  if (err instanceof SchemaError) {
    logWarn('gas.schema.error', {
      handler: 'doPost',
      action,
      phase,
      errorCode: 'SCHEMA_ERROR',
    });
    return jsonResponse(errorEnvelope('SCHEMA_ERROR', err.message));
  }

  logError('gas.request.error', {
    handler: 'doPost',
    action,
    phase,
    errorCode: 'INTERNAL_ERROR',
    errorName: getErrorName(err),
  });
  return jsonResponse(errorEnvelope('INTERNAL_ERROR', INTERNAL_ERROR_MESSAGE));
}

/**
 * GAS Web App GET entrypoint (GAS-3, SEC-1, EXC-2, ADR-0009).
 * Serves Public Reads only: never receives credentials, never touches Script
 * Properties or Sheets, and performs zero mutations. Non-public data is read
 * through `doPost` actions instead.
 * Exposed globally via `backend/build.mjs` footer when bundled to `dist/Code.js`.
 */
export function doGet(e?: GoogleAppsScript.Events.DoGet): GoogleAppsScript.Content.TextOutput {
  if (e?.parameter?.action !== 'ping') {
    return rejectRequest('doGet', 'unknown', 'INVALID_ACTION', 'Unsupported GET action');
  }

  return jsonResponse(okEnvelope({ status: 'ok' as const }));
}

/**
 * Reads all `Item` rows without `LockService` and with zero sheet mutations
 * (GAS-3, ADR-0009): a read never queues behind writers or returns `LOCK_TIMEOUT`.
 */
function listItems(trace: RequestTrace): GoogleAppsScript.Content.TextOutput {
  trace.phase = 'loadConfig';
  const spreadsheetId = getRequiredSpreadsheetId();
  if (!spreadsheetId) {
    return missingConfigResponse('listItems');
  }

  trace.phase = 'openSpreadsheet';
  const ss = SpreadsheetApp.openById(spreadsheetId);

  trace.phase = 'readItems';
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet || sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    return jsonResponse(okEnvelope([]));
  }

  const values = sheet.getDataRange().getValues();
  return jsonResponse(okEnvelope(mapRowsToItems(values)));
}

/**
 * Appends one `Item` row. Runs sheet initialization, plain-text `@` formatting,
 * batch write, and `SpreadsheetApp.flush()` under `LockService.getScriptLock()`.
 */
function createItem(trace: RequestTrace, payload: unknown): GoogleAppsScript.Content.TextOutput {
  trace.phase = 'validatePayload';
  const validation = validateCreateItemPayload(payload);
  if (!validation.ok) {
    return rejectRequest('doPost', 'createItem', 'VALIDATION_ERROR', validation.error);
  }

  const batchCheck = validateBatchWriteRows([validation.value]);
  if (!batchCheck.ok) {
    return rejectRequest('doPost', 'createItem', 'VALIDATION_ERROR', batchCheck.error);
  }

  trace.phase = 'loadConfig';
  const spreadsheetId = getRequiredSpreadsheetId();
  if (!spreadsheetId) {
    return missingConfigResponse('createItem');
  }

  trace.phase = 'acquireLock';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    logWarn('gas.lock.timeout', {
      handler: 'doPost',
      action: 'createItem',
      errorCode: 'LOCK_TIMEOUT',
    });
    return jsonResponse(errorEnvelope('LOCK_TIMEOUT', 'Server is busy, please retry'));
  }

  try {
    trace.phase = 'openSpreadsheet';
    const ss = SpreadsheetApp.openById(spreadsheetId);

    trace.phase = 'initSheet';
    const sheet = getOrCreateItemsSheet(ss);

    trace.phase = 'readHeaders';
    const lastColumn = sheet.getLastColumn();
    const headerRow = lastColumn > 0 ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0] : [];
    const col = buildColumnMap(headerRow);

    trace.phase = 'writeItem';
    const item: ItemRecord = {
      id: Utilities.getUuid(),
      code: validation.value.code,
      name: validation.value.name,
      createdAt: new Date().toISOString(),
    };

    const rowsToWrite = [buildItemRow(item, col, headerRow.length)];
    const nextRowIndex = sheet.getLastRow() + 1;
    const targetRange = sheet.getRange(nextRowIndex, 1, rowsToWrite.length, headerRow.length);

    // Apply plain-text `@` formatting to all text columns (id, code, name, createdAt) before batch write (GAS-2)
    targetRange.setNumberFormat('@');
    targetRange.setValues(rowsToWrite);

    trace.phase = 'flush';
    SpreadsheetApp.flush();

    logInfo('gas.item.created', {
      handler: 'doPost',
      action: 'createItem',
      rowCount: rowsToWrite.length,
    });

    return jsonResponse(okEnvelope(item));
  } finally {
    lock.releaseLock();
  }
}

type PostActionHandler = (
  trace: RequestTrace,
  payload: unknown,
) => GoogleAppsScript.Content.TextOutput;

/**
 * The `doPost` action whitelist and its routing in one place: an action exists
 * only if it is a key here, so adding one is a single edit.
 */
const POST_ACTION_HANDLERS = {
  listItems,
  createItem,
} satisfies Record<string, PostActionHandler>;

type PostAction = keyof typeof POST_ACTION_HANDLERS;

function isPostAction(value: unknown): value is PostAction {
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(POST_ACTION_HANDLERS, value)
  );
}

/**
 * GAS Web App POST entrypoint (GAS-1 .. GAS-5, SEC-1 .. SEC-4, EXC-2, ADR-0002, ADR-0009).
 * Dispatches whitelisted actions after body-size and JSON validation: reads
 * (`listItems`) run lock-free, writes (`createItem`) run under `LockService`.
 * A `Connected Project` adding Authenticated Reads verifies the caller's token
 * right after the action whitelist and before any action handler runs.
 * Exposed globally via `backend/build.mjs` footer when bundled to `dist/Code.js`.
 */
export function doPost(e?: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  const trace: RequestTrace = { phase: 'validateRequest' };
  let safeAction: PostAction | 'unknown' = 'unknown';

  try {
    const bodyCheck = validateRequestBodySize(e?.postData?.contents ?? '');
    if (!bodyCheck.ok) {
      return rejectRequest('doPost', safeAction, 'VALIDATION_ERROR', bodyCheck.error);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyCheck.value);
    } catch {
      return rejectRequest('doPost', safeAction, 'INVALID_JSON', 'Request body must be valid JSON');
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return rejectRequest('doPost', safeAction, 'INVALID_ACTION', 'Unsupported POST action');
    }

    const request = parsed as Record<string, unknown>;
    if (!isPostAction(request.action)) {
      return rejectRequest('doPost', safeAction, 'INVALID_ACTION', 'Unsupported POST action');
    }
    safeAction = request.action;

    return POST_ACTION_HANDLERS[safeAction](trace, request.payload);
  } catch (err) {
    return handleUnexpectedError(safeAction, trace.phase, err);
  }
}
