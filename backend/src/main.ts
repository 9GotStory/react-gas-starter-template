import { createItem, listItems } from './features/items';
import {
  jsonResponse,
  rejectRequest,
  type PostActionHandler,
  type RequestTrace,
} from './shared/actions';
import { SchemaError, errorEnvelope, okEnvelope, validateRequestBodySize } from './shared/contract';
import { getErrorName, logError, logWarn } from './shared/logger';

const INTERNAL_ERROR_MESSAGE = 'An internal server error occurred';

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
 * The `doPost` action whitelist and its routing in one place: an action exists
 * only if it is a key here. Feature Modules export handlers; this table is the only
 * place that exposes them, so a Security Review reads one list (ADR-0010).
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
