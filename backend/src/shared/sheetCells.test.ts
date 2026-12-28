import { describe, expect, it } from 'vitest';
import { MAX_BATCH_WRITE_ROWS, sanitizeSheetCell, validateBatchWriteRows } from './sheetCells';

describe('sanitizeSheetCell', () => {
  it('neutralizes formula injection prefixes including tab and carriage return', () => {
    expect(sanitizeSheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSheetCell('+123')).toBe("'+123");
    expect(sanitizeSheetCell('-123')).toBe("'-123");
    expect(sanitizeSheetCell('@cmd')).toBe("'@cmd");
    expect(sanitizeSheetCell('\t=SUM(A1:A2)')).toBe("'\t=SUM(A1:A2)");
    expect(sanitizeSheetCell('\t123')).toBe("'\t123");
    expect(sanitizeSheetCell('\r+123')).toBe("'\r+123");
    expect(sanitizeSheetCell('\r123')).toBe("'\r123");
    expect(sanitizeSheetCell('  =SUM(A1:A2)  ')).toBe("'=SUM(A1:A2)");
  });

  it('preserves leading zeros and normal strings', () => {
    expect(sanitizeSheetCell(' 00123 ')).toBe('00123');
    expect(sanitizeSheetCell('Widget A')).toBe('Widget A');
  });
});

describe('validateBatchWriteRows', () => {
  it('enforces bounded batch write row counts', () => {
    expect(validateBatchWriteRows([['id-1', '001', 'A', '2026-11-20T00:00:00.000Z']])).toEqual({
      ok: true,
    });
    expect(validateBatchWriteRows([])).toEqual({
      ok: false,
      error: 'Batch write must contain at least one row',
    });
    expect(validateBatchWriteRows(new Array(MAX_BATCH_WRITE_ROWS + 1).fill([]))).toEqual({
      ok: false,
      error: `Batch write must not exceed ${MAX_BATCH_WRITE_ROWS} rows`,
    });
  });
});
