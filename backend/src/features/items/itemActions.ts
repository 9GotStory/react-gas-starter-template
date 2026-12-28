import {
  getRequiredSpreadsheetId,
  jsonResponse,
  missingConfigResponse,
  rejectRequest,
  type RequestTrace,
} from '../../shared/actions';
import { errorEnvelope, okEnvelope } from '../../shared/contract';
import { logInfo, logWarn } from '../../shared/logger';
import { isBlankCell, validateBatchWriteRows } from '../../shared/sheetCells';
import {
  ITEMS_HEADERS,
  buildColumnMap,
  buildItemRow,
  mapRowsToItems,
  validateCreateItemPayload,
  type ItemRecord,
} from './itemLogic';

const SHEET_NAME = 'Items';
const LOCK_TIMEOUT_MS = 10_000;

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

/**
 * Reads all `Item` rows without `LockService` and with zero sheet mutations
 * (GAS-3, ADR-0009): a read never queues behind writers or returns `LOCK_TIMEOUT`.
 */
export function listItems(trace: RequestTrace): GoogleAppsScript.Content.TextOutput {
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
export function createItem(
  trace: RequestTrace,
  payload: unknown,
): GoogleAppsScript.Content.TextOutput {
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
