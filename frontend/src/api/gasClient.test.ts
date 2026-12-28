import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  GasApiError,
  parseGasEnvelope,
  pingGas,
  postGasAction,
  type GasRequestOptions,
} from './gasClient';

function createAbortAwareHangingFetch() {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }
      signal?.addEventListener(
        'abort',
        () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        },
        { once: true },
      );
    });
  });
}

/** Any action works here: transport behaviour does not depend on which Feature Module calls it. */
function postAction(options?: GasRequestOptions) {
  return postGasAction({
    action: 'sampleAction',
    validateData: (data): data is unknown => data !== undefined,
    options,
  });
}

describe('parseGasEnvelope', () => {
  const isString = (v: unknown): v is string => typeof v === 'string';

  it('returns typed data when ok is true and validator passes', () => {
    const result = parseGasEnvelope({ ok: true, data: 'hello' }, isString);
    expect(result).toBe('hello');
  });

  it('throws GasApiError when ok is false', () => {
    expect(() =>
      parseGasEnvelope(
        { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Missing code' } },
        isString,
      ),
    ).toThrowError(new GasApiError('VALIDATION_ERROR', 'Missing code'));
  });

  it('throws GasApiError on malformed envelope', () => {
    expect(() => parseGasEnvelope('not-an-object', isString)).toThrowError(
      new GasApiError('INVALID_ENVELOPE', 'Malformed response envelope from GAS API'),
    );
  });

  it('throws GasApiError when data fails validation', () => {
    expect(() => parseGasEnvelope({ ok: true, data: 123 }, isString)).toThrowError(
      new GasApiError('INVALID_DATA', 'Response data failed boundary validation'),
    );
  });
});

describe('gasClient HTTP calls', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('pings the doGet Public Read via GET preserving existing query params on absolute and relative URLs', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true, data: { status: 'ok' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      pingGas({ apiUrl: 'https://script.google.com/macros/s/test/exec?env=staging' }),
    ).resolves.toEqual({ status: 'ok' });
    await expect(pingGas({ apiUrl: '/api/gas?mode=mock' })).resolves.toEqual({ status: 'ok' });

    const [absoluteUrl, absoluteInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(absoluteUrl).toBe(
      'https://script.google.com/macros/s/test/exec?env=staging&action=ping',
    );
    expect(absoluteInit.method).toBe('GET');
    expect(absoluteInit.headers).toBeUndefined();
    expect(absoluteInit.body).toBeUndefined();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/gas?mode=mock&action=ping');
  });

  it('rejects a ping response with unexpected data as INVALID_DATA', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, data: { status: 'down' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(pingGas({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'INVALID_DATA',
    });
  });

  it('refuses to send anything to a URL that is neither HTTPS nor a relative path', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const insecureUrls = [
      'http://script.google.com/macros/s/test/exec',
      'HTTP://script.google.com/macros/s/test/exec',
      '//script.google.com/macros/s/test/exec',
      '\\\\script.google.com/macros/s/test/exec',
      'ftp://example.com/exec',
      'https:script.google.com/macros/s/test/exec',
    ];
    for (const apiUrl of insecureUrls) {
      await expect(postAction({ apiUrl })).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
      vi.stubEnv('VITE_GAS_API_URL', apiUrl);
      await expect(postAction()).rejects.toMatchObject({
        code: 'CONFIG_INVALID',
      });
    }
    vi.unstubAllEnvs();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces default 20-second timeout and classifies expiration as TIMEOUT', async () => {
    vi.useFakeTimers();
    expect(DEFAULT_REQUEST_TIMEOUT_MS).toBe(20_000);

    vi.stubGlobal('fetch', createAbortAwareHangingFetch());

    const requestPromise = postAction({ apiUrl: '/api/gas' });
    const expectation = expect(requestPromise).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'TIMEOUT',
    });

    await vi.advanceTimersByTimeAsync(20_000);
    await expectation;
  });

  it('supports custom timeoutMs and distinguishes TIMEOUT from caller ABORTED', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', createAbortAwareHangingFetch());

    const callerController = new AbortController();
    const requestPromise = postAction({
      apiUrl: '/api/gas',
      timeoutMs: 250,
      signal: callerController.signal,
    });
    const expectation = expect(requestPromise).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'TIMEOUT',
    });

    await vi.advanceTimersByTimeAsync(250);
    await expectation;
    expect(callerController.signal.aborted).toBe(false);
  });

  it('classifies mid-flight caller AbortSignal cancellation as ABORTED rather than TIMEOUT', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', createAbortAwareHangingFetch());

    const callerController = new AbortController();
    const requestPromise = postAction({
      apiUrl: '/api/gas',
      timeoutMs: 10_000,
      signal: callerController.signal,
    });
    const expectation = expect(requestPromise).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'ABORTED',
    });

    callerController.abort();
    await expectation;
  });

  it('rejects immediately with ABORTED without calling fetch when caller signal is already aborted', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const callerController = new AbortController();
    callerController.abort();

    await expect(
      postAction({ apiUrl: '/api/gas', signal: callerController.signal }),
    ).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'ABORTED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('classifies HTTP 200 HTML response as NON_JSON_RESPONSE instead of raw SyntaxError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!DOCTYPE html><html><body>Google Sign-In</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    );

    await expect(postAction({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'NON_JSON_RESPONSE',
      status: 200,
    });
  });

  it('classifies HTTP 200 unparseable plain-text response as NON_JSON_RESPONSE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('Apps Script temporary error page', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
      ),
    );

    await expect(postAction({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'NON_JSON_RESPONSE',
      status: 200,
    });
  });

  it('preserves HTTP status on non-2xx responses as HTTP_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Too Many Requests', { status: 429 })),
    );

    await expect(postAction({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'HTTP_ERROR',
      status: 429,
    });
  });

  it('classifies fetch network failures as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(postAction({ apiUrl: '/api/gas' })).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'NETWORK_ERROR',
    });
  });
});
