import { SchemaError } from '../../shared/contract';
import {
  FORMULA_PREFIX_REGEX,
  isBlankCell,
  normalizeCellToString,
  sanitizeSheetCell,
} from '../../shared/sheetCells';

export const ITEMS_HEADERS = ['id', 'code', 'name', 'createdAt'] as const;

export type ItemHeader = (typeof ITEMS_HEADERS)[number];

export const MAX_ITEM_CODE_LENGTH = 64;
export const MAX_ITEM_NAME_LENGTH = 200;

export interface ItemRecord {
  id: string;
  code: string;
  name: string;
  createdAt: string;
}

export type ColumnMap = Record<ItemHeader, number>;

/**
 * Builds a column-index map from the central header row so handlers
 * never rely on hardcoded column positions.
 */
export function buildColumnMap(headerRow: readonly unknown[]): ColumnMap {
  const indexByName = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    indexByName.set(String(cell ?? '').trim(), idx);
  });

  const map = {} as ColumnMap;
  for (const header of ITEMS_HEADERS) {
    const idx = indexByName.get(header);
    if (idx === undefined) {
      throw new SchemaError(`Missing required sheet header: ${header}`);
    }
    map[header] = idx;
  }
  return map;
}

/**
 * Maps a 2D batch range from `getValues()` into typed `ItemRecord[]`.
 * Filters blank rows and normalizes `Date` cells to ISO-8601 strings.
 */
export function mapRowsToItems(values: readonly (readonly unknown[])[]): ItemRecord[] {
  if (values.length === 0) {
    return [];
  }

  if (values.length === 1 && values[0].every(isBlankCell)) {
    return [];
  }

  const col = buildColumnMap(values[0]);
  if (values.length === 1) {
    return [];
  }

  const items: ItemRecord[] = [];
  for (const row of values.slice(1)) {
    const isBlankItemRow = ITEMS_HEADERS.every((header) => isBlankCell(row[col[header]]));
    if (isBlankItemRow) {
      continue;
    }

    items.push({
      id: normalizeCellToString(row[col.id]),
      code: normalizeCellToString(row[col.code]),
      name: normalizeCellToString(row[col.name]),
      createdAt: normalizeCellToString(row[col.createdAt]),
    });
  }

  return items;
}

function validateBoundedTextField(
  fieldName: 'code' | 'name',
  rawValue: string,
  maxLength: number,
): { ok: true; value: string } | { ok: false; error: string } {
  const normalized = FORMULA_PREFIX_REGEX.test(rawValue) ? rawValue.trimEnd() : rawValue.trim();

  if (normalized.length > maxLength) {
    return {
      ok: false,
      error: `${fieldName} must not exceed ${maxLength} characters`,
    };
  }

  return { ok: true, value: sanitizeSheetCell(normalized) };
}

/**
 * Validates raw `createItem` POST payload parsed as `unknown`.
 */
export function validateCreateItemPayload(
  raw: unknown,
): { ok: true; value: { code: string; name: string } } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Payload must be an object' };
  }

  const record = raw as Record<string, unknown>;
  if (typeof record.code !== 'string' || typeof record.name !== 'string') {
    return { ok: false, error: 'Both code and name must be strings' };
  }

  if (!record.code.trim() || !record.name.trim()) {
    return { ok: false, error: 'Both code and name are required' };
  }

  const codeCheck = validateBoundedTextField('code', record.code, MAX_ITEM_CODE_LENGTH);
  if (!codeCheck.ok) {
    return codeCheck;
  }

  const nameCheck = validateBoundedTextField('name', record.name, MAX_ITEM_NAME_LENGTH);
  if (!nameCheck.ok) {
    return nameCheck;
  }

  return {
    ok: true,
    value: {
      code: codeCheck.value,
      name: nameCheck.value,
    },
  };
}

/**
 * Maps an `ItemRecord` into a single sheet row aligned with the resolved column schema.
 */
export function buildItemRow(item: ItemRecord, col: ColumnMap, columnCount: number): string[] {
  const row = new Array<string>(columnCount).fill('');
  row[col.id] = item.id;
  row[col.code] = item.code;
  row[col.name] = item.name;
  row[col.createdAt] = item.createdAt;
  return row;
}
