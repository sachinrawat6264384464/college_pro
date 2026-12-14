import { RoleCode } from '@cms/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { getSafeRedirectPath } from '@/lib/redirect-utils';
import { useAuthStore } from '@/stores/auth-store';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiFetch, Single-Flight Refresh & Error Mapping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    useAuthStore.getState().clearSession(null);
  });

  it('attaches Bearer token from memory store and never touches localStorage', async () => {
    useAuthStore.getState().setAuthenticated('mem-access-token-1', {
      id: 'user-1',
      institutionId: 'inst-1',
      email: 'student@college.edu',
      fullName: 'Aarav Sharma',
      phone: null,
      avatarUrl: null,
      roles: [RoleCode.STUDENT],
      lastLoginAt: null,
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { items: [] } }, 200));

    const result = await apiFetch<{ items: unknown[] }>('/students');
    expect(result.data.items).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(String(url)).toContain('/students');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer mem-access-token-1');
    expect(window.localStorage.length).toBe(0);
  });

  it('deduplicates concurrent 401 silent refreshes and retries queued requests', async () => {
    useAuthStore.getState().setAuthenticated('expired-access-token', {
      id: 'user-1',
      institutionId: 'inst-1',
      email: 'coord@college.edu',
      fullName: 'Coordinator One',
      phone: null,
      avatarUrl: null,
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      lastLoginAt: null,
    });

    let callIndex = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(
          {
            success: true,
            data: { accessToken: 'fresh-access-token-2', expiresIn: '15m' },
          },
          200,
        );
      }

      const headers = init?.headers as Headers;
      if (headers.get('Authorization') === 'Bearer fresh-access-token-2') {
        callIndex += 1;
        return jsonResponse({ success: true, data: { ok: true, seq: callIndex } }, 200);
      }

      return jsonResponse(
        {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Token expired' },
        },
        401,
      );
    });

    const [resA, resB] = await Promise.all([
      apiFetch<{ ok: boolean }>('/notifications/unread-count'),
      apiFetch<{ ok: boolean }>('/announcements'),
    ]);

    expect(resA.data.ok).toBe(true);
    expect(resB.data.ok).toBe(true);
    const refreshCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
    expect(useAuthStore.getState().accessToken).toBe('fresh-access-token-2');
  });

  it('clears session with expiry message when refresh cookie fails', async () => {
    useAuthStore.getState().setAuthenticated('stale-token', {
      id: 'user-1',
      institutionId: 'inst-1',
      email: 'admin@college.edu',
      fullName: 'Admin One',
      phone: null,
      avatarUrl: null,
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      lastLoginAt: null,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/auth/refresh')) {
        return jsonResponse(
          { success: false, error: { code: 'UNAUTHORIZED', message: 'Refresh revoked' } },
          401,
        );
      }
      return jsonResponse(
        { success: false, error: { code: 'UNAUTHORIZED', message: 'Access expired' } },
        401,
      );
    });

    await expect(apiFetch('/users')).rejects.toBeInstanceOf(ApiClientError);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().sessionExpiredMessage).toContain('expired');
  });

  it('maps API error statuses cleanly and blocks open redirects', () => {
    expect(
      getFriendlyErrorMessage(
        new ApiClientError(400, 'BAD_REQUEST', 'Validation failed', [
          'email must be valid',
          'password too short',
        ]),
      ),
    ).toBe('email must be valid. password too short');

    expect(
      getFriendlyErrorMessage(new ApiClientError(403, 'FORBIDDEN', 'Outside scope')),
    ).toBe('Outside scope');

    expect(
      getFriendlyErrorMessage(new ApiClientError(500, 'INTERNAL_SERVER_ERROR', 'Boom')),
    ).toContain('server error');

    expect(getSafeRedirectPath('/reviews/123')).toBe('/reviews/123');
    expect(getSafeRedirectPath('//evil.example/phish')).toBe('/dashboard');
    expect(getSafeRedirectPath('https://evil.example')).toBe('/dashboard');
  });
});
