import '@testing-library/jest-dom/vitest';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GasApiError } from '../../api/gasClient';
import * as itemsApi from './itemsApi';
import { ItemsPanel } from './ItemsPanel';

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <ItemsPanel />
    </QueryClientProvider>,
  );
}

describe('ItemsPanel', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    onlineManager.setOnline(true);
  });

  it('announces loading status and renders empty state when GAS returns no items', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValueOnce([]);
    renderPanel();

    const loadingStatus = screen.getByText(/loading items/i);
    expect(loadingStatus).toHaveAttribute('role', 'status');
    expect(screen.getByRole('region', { name: /^items$/i })).toHaveAttribute('aria-busy', 'true');

    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^items$/i })).toHaveAttribute('aria-busy', 'false');
  });

  it('renders fetched items in a semantic list preserving leading-zero codes', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValueOnce([
      {
        id: '1',
        code: '0042',
        name: 'Sample Widget',
        createdAt: '2026-11-20T00:00:00.000Z',
      },
    ]);
    renderPanel();

    const list = await screen.findByRole('list');
    expect(list).toBeInTheDocument();
    const listItems = screen.getAllByRole('listitem');
    expect(listItems).toHaveLength(1);
    expect(listItems[0]).toHaveTextContent('0042');
    expect(listItems[0]).toHaveTextContent('Sample Widget');
  });

  it('announces load failures in an accessible alert region', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockRejectedValueOnce(new Error('Network down'));
    renderPanel();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/failed to load items: network down/i);
  });

  it('creates an item through labeled form inputs, preserves leading zeros, and refreshes the list', async () => {
    const createdItem: itemsApi.ItemDto = {
      id: 'item-2',
      code: '00123',
      name: 'Leading Zero Widget',
      createdAt: '2026-11-27T00:00:00.000Z',
    };

    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValueOnce([]).mockResolvedValueOnce([createdItem]);
    const createItemSpy = vi.spyOn(itemsApi, 'createItem').mockResolvedValueOnce(createdItem);

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    const saveButton = screen.getByRole('button', { name: /^save$/i });

    fireEvent.change(codeInput, { target: { value: '  00123  ' } });
    fireEvent.change(nameInput, { target: { value: '  Leading Zero Widget  ' } });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(createItemSpy).toHaveBeenCalledWith({
        code: '00123',
        name: 'Leading Zero Widget',
      });
    });

    expect(await screen.findByText('00123')).toBeInTheDocument();
    expect(screen.getByText('Leading Zero Widget')).toBeInTheDocument();
    expect(codeInput).toHaveValue('');
    expect(nameInput).toHaveValue('');
  });

  it('shows an accessible validation alert and skips submission when required fields are blank', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValueOnce([]);
    const createItemSpy = vi.spyOn(itemsApi, 'createItem');

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    const saveButton = screen.getByRole('button', { name: /^save$/i });

    fireEvent.change(codeInput, { target: { value: '   ' } });
    fireEvent.click(saveButton);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/both item code and item name are required/i);
    expect(codeInput).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(createItemSpy).not.toHaveBeenCalled();

    fireEvent.change(codeInput, { target: { value: '009' } });
    expect(codeInput).toHaveAttribute('aria-invalid', 'false');
  });

  it('disables submission while a create mutation is in flight and prevents duplicate submits', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);

    let resolveCreate!: (value: itemsApi.ItemDto) => void;
    const pendingCreate = new Promise<itemsApi.ItemDto>((resolve) => {
      resolveCreate = resolve;
    });
    const createItemSpy = vi.spyOn(itemsApi, 'createItem').mockReturnValueOnce(pendingCreate);

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    fireEvent.change(codeInput, { target: { value: '007' } });
    fireEvent.change(nameInput, { target: { value: 'In-flight Item' } });

    const form = codeInput.closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    const savingButton = await screen.findByRole('button', { name: /saving/i });
    expect(savingButton).toBeDisabled();
    expect(form).toHaveAttribute('aria-busy', 'true');

    // Attempt a duplicate submit while the first mutation is still pending
    fireEvent.submit(form!);
    expect(createItemSpy).toHaveBeenCalledTimes(1);

    resolveCreate({
      id: 'item-3',
      code: '007',
      name: 'In-flight Item',
      createdAt: '2026-11-27T00:00:00.000Z',
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
    });
    expect(form).toHaveAttribute('aria-busy', 'false');
  });

  it('announces server create errors in an accessible alert and preserves entered values', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);
    vi.spyOn(itemsApi, 'createItem').mockRejectedValueOnce(
      new GasApiError('VALIDATION_ERROR', 'code must not exceed 64 characters'),
    );

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    fireEvent.change(codeInput, { target: { value: '00123' } });
    fireEvent.change(nameInput, { target: { value: 'Widget' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/code must not exceed 64 characters/i);
    expect(codeInput).toHaveValue('00123');
    expect(nameInput).toHaveValue('Widget');
  });

  it('shows a waiting status instead of a false empty state while the first load is paused offline', async () => {
    onlineManager.setOnline(false);
    const fetchItemsSpy = vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);
    renderPanel();

    expect(screen.getByText(/waiting for a network connection/i)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/no items found/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchItemsSpy).not.toHaveBeenCalled();

    onlineManager.setOnline(true);

    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();
    expect(screen.queryByText(/waiting for a network connection/i)).not.toBeInTheDocument();
  });

  it('refreshes the list after a failed create so a row GAS already wrote is not submitted twice', async () => {
    const writtenItem: itemsApi.ItemDto = {
      id: 'item-9',
      code: '00900',
      name: 'Timed Out Widget',
      createdAt: '2026-11-27T00:00:00.000Z',
    };
    const fetchItemsSpy = vi
      .spyOn(itemsApi, 'fetchItems')
      .mockResolvedValueOnce([])
      .mockResolvedValue([writtenItem]);
    vi.spyOn(itemsApi, 'createItem').mockRejectedValueOnce(
      new GasApiError('TIMEOUT', 'GAS POST request timed out after 20000ms'),
    );

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/item code/i), { target: { value: '00900' } });
    fireEvent.change(screen.getByLabelText(/item name/i), {
      target: { value: 'Timed Out Widget' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/timed out/i);
    expect(await screen.findByText('Timed Out Widget')).toBeInTheDocument();
    expect(fetchItemsSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the loaded list visible and announces the failure when a refresh fails', async () => {
    const existingItem: itemsApi.ItemDto = {
      id: 'item-1',
      code: '0042',
      name: 'Sample Widget',
      createdAt: '2026-11-20T00:00:00.000Z',
    };
    vi.spyOn(itemsApi, 'fetchItems')
      .mockResolvedValueOnce([existingItem])
      .mockRejectedValue(new GasApiError('NETWORK_ERROR', 'Failed to fetch'));
    vi.spyOn(itemsApi, 'createItem').mockResolvedValueOnce({
      id: 'item-2',
      code: '0043',
      name: 'Second Widget',
      createdAt: '2026-11-27T00:00:00.000Z',
    });

    renderPanel();
    expect(await screen.findByText('Sample Widget')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/item code/i), { target: { value: '0043' } });
    fireEvent.change(screen.getByLabelText(/item name/i), { target: { value: 'Second Widget' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /failed to refresh items: failed to fetch/i,
    );
    expect(screen.getByText('Sample Widget')).toBeInTheDocument();
  });

  it('moves focus to the first blank field when validation fails', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);
    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    const saveButton = screen.getByRole('button', { name: /^save$/i });

    fireEvent.click(saveButton);
    expect(codeInput).toHaveFocus();

    fireEvent.change(codeInput, { target: { value: '00123' } });
    fireEvent.click(saveButton);
    expect(nameInput).toHaveFocus();
  });

  it('does not bring back an earlier server error after a later validation error is corrected', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);
    vi.spyOn(itemsApi, 'createItem').mockRejectedValueOnce(
      new GasApiError('VALIDATION_ERROR', 'code must not exceed 64 characters'),
    );

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    const saveButton = screen.getByRole('button', { name: /^save$/i });

    fireEvent.change(codeInput, { target: { value: '00123' } });
    fireEvent.change(nameInput, { target: { value: 'Widget' } });
    fireEvent.click(saveButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(/must not exceed 64 characters/i);

    fireEvent.change(codeInput, { target: { value: '' } });
    fireEvent.click(saveButton);
    expect(screen.getByRole('alert')).toHaveTextContent(
      /both item code and item name are required/i,
    );

    fireEvent.change(codeInput, { target: { value: '00124' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('announces a successful save and keeps text typed while the save was in flight', async () => {
    vi.spyOn(itemsApi, 'fetchItems').mockResolvedValue([]);
    let resolveCreate!: (value: itemsApi.ItemDto) => void;
    vi.spyOn(itemsApi, 'createItem').mockReturnValueOnce(
      new Promise<itemsApi.ItemDto>((resolve) => {
        resolveCreate = resolve;
      }),
    );

    renderPanel();
    expect(await screen.findByText(/no items found/i)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/item code/i);
    const nameInput = screen.getByLabelText(/item name/i);
    fireEvent.change(codeInput, { target: { value: '00123' } });
    fireEvent.change(nameInput, { target: { value: 'First Widget' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await screen.findByRole('button', { name: /saving/i });

    // The user starts the next item before the first save returns
    fireEvent.change(nameInput, { target: { value: 'Second Widget' } });

    resolveCreate({
      id: 'item-7',
      code: '00123',
      name: 'First Widget',
      createdAt: '2026-11-27T00:00:00.000Z',
    });

    expect(await screen.findByText('Item 00123 saved.')).toHaveAttribute('role', 'status');
    expect(codeInput).toHaveValue('');
    expect(nameInput).toHaveValue('Second Widget');
  });
});
