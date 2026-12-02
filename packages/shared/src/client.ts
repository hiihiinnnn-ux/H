export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export function client(base: string, getToken?: () => string | null) {
  return async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const headers = new Headers({ Accept: 'application/json' });
    const token = getToken?.();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 22_000);
    let response: Response;
    try {
      response = await fetch(`${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: abort.signal,
      });
    } catch (error) {
      if (abort.signal.aborted) throw new TypeError('DARB request timed out', { cause: error });
      throw error;
    } finally { clearTimeout(timer); }
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(response.status, payload.code ?? 'request_failed');
    }
    return response.json() as Promise<T>;
  };
}

export const queryString = (args: Record<string, string>) => new URLSearchParams(args).toString();
