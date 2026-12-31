import type { ApiError, ErrorCode } from '@finora/contracts';

export class ApiRequestError extends Error {
  readonly code: ErrorCode | 'NETWORK';
  readonly fields: Record<string, string>;
  constructor(readonly status: number, body: Partial<Omit<ApiError, 'code'>> & { code: ErrorCode | 'NETWORK' }) {
    super(body.message ?? body.code);
    this.code = body.code;
    this.fields = body.fields ?? {};
  }
}

const HEADERS = { 'x-finora-client': 'web' };
let refreshing: Promise<boolean> | null = null;

/** One refresh serves every request that found the access token expired at the same moment. */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', headers: HEADERS }).then((r) => r.ok, () => false).finally(() => { refreshing = null; });
  return refreshing;
}

async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  try {
    return await fetch(`/api/v1${path}`, {
      method, headers: { ...HEADERS, ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiRequestError(0, { code: 'NETWORK' });
  }
}

async function call<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let response = await send(method, path, body, headers);
  const isSignIn = path.startsWith('/auth/') && path !== '/auth/sessions' && !path.startsWith('/auth/change');
  if (response.status === 401 && !isSignIn && (await refreshSession())) response = await send(method, path, body, headers);
  if (!response.ok) {
    const error = await response.json().catch(() => ({ code: 'INTERNAL' })) as ApiError;
    throw new ApiRequestError(response.status, error);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string) => call<T>('GET', path),
  post: <T = void>(path: string, body: unknown = {}, idempotencyKey?: string) => call<T>('POST', path, body, idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined),
  patch: <T = void>(path: string, body: unknown) => call<T>('PATCH', path, body),
  put: <T = void>(path: string, body: unknown) => call<T>('PUT', path, body),
  delete: <T = void>(path: string, body?: unknown) => call<T>('DELETE', path, body),
};
