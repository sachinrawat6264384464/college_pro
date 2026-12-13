'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { authApi } from '@/features/auth/api';
import { AUTH_QUERY_KEYS } from '@/features/auth/hooks';
import { refreshAccessTokenSingleFlight } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      const currentStatus = useAuthStore.getState().status;
      if (currentStatus !== 'idle') {
        return;
      }

      useAuthStore.getState().setLoading();

      const accessToken = await refreshAccessTokenSingleFlight();
      if (!active) {
        return;
      }

      if (!accessToken) {
        useAuthStore.getState().clearSession(null);
        return;
      }

      try {
        const user = await authApi.getMe();
        if (!active) {
          return;
        }
        useAuthStore.getState().setAuthenticated(accessToken, user);
        queryClient.setQueryData(AUTH_QUERY_KEYS.me, user);
      } catch {
        if (active) {
          useAuthStore.getState().clearSession(null);
        }
      }
    }

    void bootstrapSession();

    return () => {
      active = false;
    };
  }, [queryClient]);

  return <>{children}</>;
}
