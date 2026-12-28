import { errorEnvelope, type ApiEnvelope, type BackendErrorCode } from './contract';
import { logWarn } from './logger';

/** Tracks the current step of a request so unexpected errors log where they happened. */
export interface RequestTrace {
  phase: string;
}

export type PostActionHandler = (
  trace: RequestTrace,
  payload: unknown,
) => GoogleAppsScript.Content.TextOutput;

/**
 * Resolves `SPREADSHEET_ID` strictly from Script Properties (ADR-0002).
 * Returns `null` when unset so callers fail closed with `CONFIG_MISSING`
 * without falling back to `SpreadsheetApp.getActiveSpreadsheet()`.
 */
export function getRequiredSpreadsheetId(): string | null {
  const raw = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
}

export function jsonResponse<T>(payload: ApiEnvelope<T>): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/**
 * Answers a request refused before any work was done, and records that it happened.
 * Logs only the canonical code and a whitelisted action name (`unknown` otherwise),
 * never the caller-supplied action, message, or body.
 */
export function rejectRequest(
  handler: 'doGet' | 'doPost',
  action: string,
  errorCode: BackendErrorCode,
  message: string,
): GoogleAppsScript.Content.TextOutput {
  logWarn('gas.request.rejected', { handler, action, errorCode });
  return jsonResponse(errorEnvelope(errorCode, message));
}

export function missingConfigResponse(action: string): GoogleAppsScript.Content.TextOutput {
  logWarn('gas.config.missing', {
    handler: 'doPost',
    action,
    errorCode: 'CONFIG_MISSING',
  });
  return jsonResponse(errorEnvelope('CONFIG_MISSING', 'SPREADSHEET_ID is not configured'));
}
