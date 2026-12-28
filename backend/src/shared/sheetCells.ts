export const MAX_BATCH_WRITE_ROWS = 500;

export const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Prevents Google Sheets formula injection by prefixing cells starting with
 * `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`).
 */
export function sanitizeSheetCell(value: unknown): string {
  const raw = String(value ?? '');
  if (FORMULA_PREFIX_REGEX.test(raw)) {
    return `'${raw}`;
  }

  const trimmed = raw.trim();
  if (FORMULA_PREFIX_REGEX.test(trimmed)) {
    return `'${trimmed}`;
  }

  return trimmed;
}

export function isBlankCell(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim() === '';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime());
  }
  return false;
}

export function normalizeCellToString(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  return String(value);
}

/**
 * Enforces bounded batch write row counts before touching any Sheet range.
 */
export function validateBatchWriteRows(
  rows: readonly unknown[],
): { ok: true } | { ok: false; error: string } {
  if (rows.length === 0) {
    return { ok: false, error: 'Batch write must contain at least one row' };
  }
  if (rows.length > MAX_BATCH_WRITE_ROWS) {
    return {
      ok: false,
      error: `Batch write must not exceed ${MAX_BATCH_WRITE_ROWS} rows`,
    };
  }
  return { ok: true };
}
