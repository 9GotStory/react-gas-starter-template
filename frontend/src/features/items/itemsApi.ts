import { isRecord, postGasAction, type GasRequestOptions } from '../../api/gasClient';

export interface ItemDto {
  id: string;
  code: string;
  name: string;
  createdAt: string;
}

export interface CreateItemInput {
  code: string;
  name: string;
}

function isItemDto(value: unknown): value is ItemDto {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.code === 'string' &&
    typeof value.name === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isItemList(value: unknown): value is ItemDto[] {
  return Array.isArray(value) && value.every(isItemDto);
}

/** Reads all items through the lock-free `doPost` read action `listItems` (ADR-0009). */
export async function fetchItems(options?: GasRequestOptions): Promise<ItemDto[]> {
  return postGasAction({ action: 'listItems', validateData: isItemList, options });
}

/** Creates one item through the `doPost` write action `createItem`. */
export async function createItem(
  input: CreateItemInput,
  options?: GasRequestOptions,
): Promise<ItemDto> {
  return postGasAction({ action: 'createItem', payload: input, validateData: isItemDto, options });
}
