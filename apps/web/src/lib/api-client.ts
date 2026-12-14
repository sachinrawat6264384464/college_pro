import type { ApiErrorResponse, ApiSuccessResponse } from '@cms/shared';
import { ApiClientError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean;
  retryOn401?: boolean;
}

interface RefreshTokenPayload {
  accessToken: string;
  expiresIn: string;
}

const AUTH_NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

let inFlightRefreshPromise: Promise<string | null> | null = null;

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });

      const payload = await parseJsonSafe<
        ApiSuccessResponse<RefreshTokenPayload> | ApiErrorResponse
      >(response);

      if (!response.ok || !payload || !payload.success || !payload.data?.accessToken) {
        return null;
      }

      useAuthStore.getState().setAccessToken(payload.data.accessToken);
      return payload.data.accessToken;
    } catch {
      return null;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

function buildHeaders(initHeaders: HeadersInit | undefined, body: BodyInit | null | undefined, token: string | null, skipAuth: boolean): Headers {
  const headers = new Headers(initHeaders);
  if (!headers.has('Content-Type') && !(body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuth && token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

export interface BlobDownloadResult {
  blob: Blob;
  filename: string | null;
  rowCount: number | null;
  exportLogId: string | null;
}

function extractFilenameFromDisposition(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1]?.trim() ?? null;
}

async function performAuthenticatedFetch(
  path: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  const { skipAuth = false, retryOn401 = true, ...init } = options;
  const currentToken = useAuthStore.getState().accessToken;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: buildHeaders(init.headers, init.body, currentToken, skipAuth),
    credentials: 'include',
  });

  if (
    response.status === 401 &&
    !skipAuth &&
    retryOn401 &&
    !AUTH_NO_REFRESH_PATHS.has(path)
  ) {
    const refreshedToken = await refreshAccessTokenSingleFlight();
    if (refreshedToken) {
      const retryHeaders = buildHeaders(init.headers, init.body, refreshedToken, false);
      retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);

      const retryResponse = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers: retryHeaders,
        credentials: 'include',
      });

      if (retryResponse.status === 401) {
        useAuthStore.getState().clearSession('Your session has expired. Please sign in again.');
      }
      return retryResponse;
    }

    useAuthStore.getState().clearSession('Your session has expired. Please sign in again.');
  }

  return response;
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiSuccessResponse<T>> {
  const response = await performAuthenticatedFetch(path, options);
  const payload = await parseJsonSafe<ApiSuccessResponse<T> | ApiErrorResponse>(response);

  if (!response.ok || !payload || !payload.success) {
    const errorPayload = payload as ApiErrorResponse | null;
    throw new ApiClientError(
      response.status,
      errorPayload?.error?.code ?? 'REQUEST_FAILED',
      errorPayload?.error?.message ?? (response.statusText || 'Request failed'),
      errorPayload?.error?.details,
      errorPayload?.error?.requestId,
    );
  }

  return payload;
}

export async function apiFetchBlob(
  path: string,
  options: ApiRequestOptions = {},
): Promise<BlobDownloadResult> {
  const response = await performAuthenticatedFetch(path, options);
  if (!response.ok) {
    const errorPayload = await parseJsonSafe<ApiErrorResponse>(response);
    throw new ApiClientError(
      response.status,
      errorPayload?.error?.code ?? 'EXPORT_FAILED',
      errorPayload?.error?.message ?? (response.statusText || 'Export failed'),
      errorPayload?.error?.details,
      errorPayload?.error?.requestId,
    );
  }

  const blob = await response.blob();
  const rowCountHeader = response.headers.get('x-export-row-count');
  const parsedRows = rowCountHeader !== null ? Number(rowCountHeader) : NaN;
  return {
    blob,
    filename: extractFilenameFromDisposition(response.headers.get('content-disposition')),
    rowCount: Number.isFinite(parsedRows) ? parsedRows : null,
    exportLogId: response.headers.get('x-export-log-id'),
  };
}

export { ApiClientError };
