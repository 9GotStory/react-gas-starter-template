import { afterEach, describe, expect, it, vi } from 'vitest';
import { createItem, fetchItems } from './itemsApi';

describe('itemsApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends POST with text/plain;charset=utf-8 and AbortSignal to avoid CORS preflight', async () => {
    const created = {
      id: '1',
      code: '0042',
      name: 'Sample',
      createdAt: '2026-11-20T00:00:00.000Z',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: created }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await createItem(
      { code: '0042', name: 'Sample' },
      { apiUrl: 'https://script.google.com/macros/s/test/exec' },
    );

    expect(result).toEqual(created);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://script.google.com/macros/s/test/exec');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' });
    expect(init.body).toBe(
      JSON.stringify({
        action: 'createItem',
        payload: { code: '0042', name: 'Sample' },
      }),
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('fetches and validates item list via POST listItems without putting anything in the URL', async () => {
    const items = [
      { id: '1', code: '0042', name: 'Sample', createdAt: '2026-11-20T00:00:00.000Z' },
    ];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: items }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchItems({
      apiUrl: 'https://script.google.com/macros/s/test/exec?env=staging',
    });

    expect(result).toEqual(items);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('https://script.google.com/macros/s/test/exec?env=staging');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' });
    expect(init.body).toBe(JSON.stringify({ action: 'listItems' }));
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('supports relative URL paths for POST reads and writes', async () => {
    const items = [
      { id: '1', code: '00123', name: 'Mock Item', createdAt: '2026-11-20T00:00:00.000Z' },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: items }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: items[0] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const fetched = await fetchItems({ apiUrl: '/api/gas?mode=mock' });
    const created = await createItem({ code: '00123', name: 'Mock Item' }, { apiUrl: '/api/gas' });

    expect(fetched).toEqual(items);
    expect(created).toEqual(items[0]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/gas?mode=mock');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/gas');
  });

  it('rejects a list containing a malformed item as INVALID_DATA', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            data: [{ id: '1', code: 42, name: 'A', createdAt: 'now' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(fetchItems({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
  });
});
