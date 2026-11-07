import { currentIdTokenOrNull } from '../auth/AuthContext';

/**
 * Mirrors android-app/.../data/remote/NetworkModule.kt +
 * AuthInterceptor.kt: attaches a Bearer token (refreshing first if stale —
 * transparent via currentIdTokenOrNull) to every request, against the
 * same CORS-open HTTP API (aws-backend/infra/lib/api-stack.ts) the Android
 * app talks to. Errors are parsed the same way AiRepository.unwrap /
 * each *Repository.sync* function treats a non-2xx response: pull
 * `error` out of the JSON body (ApiErrorBody's shape) when present.
 */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | undefined>;
}

function resolveUrl(path: string, query?: Record<string, string | undefined>): string {
  // API_BASE_URL must end in a slash (same convention
  // TodoApiService.kt's doc comment documents for Retrofit) so relative
  // paths like "todos" resolve under it rather than replacing the path.
  const url = new URL(path, API_BASE_URL);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = await currentIdTokenOrNull();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(resolveUrl(path, options.query), {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body && typeof body.error === 'string') message = body.error;
    } catch {
      // Non-JSON error body — keep the generic message above.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const apiGet = <T,>(path: string, query?: Record<string, string | undefined>) =>
  request<T>(path, { method: 'GET', query });
export const apiPost = <T,>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body });
export const apiPatch = <T,>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body });
export const apiDelete = (path: string) => request<void>(path, { method: 'DELETE' });
