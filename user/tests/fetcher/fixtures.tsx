import type { PropsWithChildren } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { getSession, useSession } from 'next-auth/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, vi } from 'vitest';

export const session = {
  accessToken: 'test-token',
  client: 'test-client',
  uid: 'visitor@example.test',
  expires: '2099-01-01',
};

export const fetchMock = vi.fn<typeof fetch>();
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });
export const noContent = () => new Response(null, { status: 204 });

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async (input) => {
    throw new Error('Unexpected fetch: ' + String(input));
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(getSession).mockResolvedValue(session);
  vi.mocked(useSession).mockReturnValue({
    data: session,
    status: 'authenticated',
    update: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

export function renderApiHook<T>(hook: () => T) {
  const cache = new Map();
  const wrapper = ({ children }: PropsWithChildren) => (
    <SWRConfig value={{ provider: () => cache, shouldRetryOnError: false }}>
      {children}
    </SWRConfig>
  );
  return renderHook(hook, { wrapper });
}

export const requests = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url).replace('http://api.test', ''),
    method: init?.method,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  }));

export const expectAuth = () => {
  expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
  for (const [, init] of fetchMock.mock.calls) {
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      'access-token': session.accessToken,
      client: session.client,
      uid: session.uid,
    });
  }
};

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
