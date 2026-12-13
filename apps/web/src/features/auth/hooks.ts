'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/features/auth/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

export const AUTH_QUERY_KEYS = {
  me: ['auth', 'me'] as const,
  sessions: ['auth', 'sessions'] as const,
};

export function useAuthSessionsQuery(enabled = true) {
  const status = useAuthStore((state) => state.status);
  return useQuery({
    queryKey: AUTH_QUERY_KEYS.sessions,
    queryFn: () => authApi.listSessions(),
    enabled: enabled && status === 'authenticated',
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);

  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (data) => {
      setAuthenticated(data.accessToken, data.user);
      queryClient.setQueryData(AUTH_QUERY_KEYS.me, data.user);
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((state) => state.clearSession);

  return useMutation({
    mutationFn: async () => {
      try {
        await authApi.logout();
      } catch {
        // Clear local session state even if server token already expired
      }
    },
    onSettled: () => {
      clearSession(null);
      queryClient.clear();
    },
  });
}

export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: authApi.forgotPassword,
  });
}

export function useResetPasswordMutation() {
  return useMutation({
    mutationFn: authApi.resetPassword,
  });
}

export function useChangePasswordMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: () => {
      toast.success(
        'Password updated',
        'Other active sessions were revoked for security.',
      );
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.sessions });
    },
    onError: (error) => {
      toast.error('Unable to update password', getFriendlyErrorMessage(error));
    },
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: authApi.revokeSession,
    onSuccess: () => {
      toast.success('Session revoked');
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.sessions });
    },
    onError: (error) => {
      toast.error('Unable to revoke session', getFriendlyErrorMessage(error));
    },
  });
}

export function useRevokeAllSessionsMutation() {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((state) => state.clearSession);

  return useMutation({
    mutationFn: authApi.revokeAllSessions,
    onSuccess: () => {
      clearSession('All active sessions were signed out.');
      queryClient.clear();
      toast.success('All sessions revoked');
    },
    onError: (error) => {
      toast.error('Unable to revoke sessions', getFriendlyErrorMessage(error));
    },
  });
}
