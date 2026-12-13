'use client';

import type { RoleCode } from '@cms/shared';
import { create } from 'zustand';

export interface AuthUser {
  id: string;
  institutionId: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  roles: RoleCode[];
  lastLoginAt: string | null;
}

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthStoreState {
  accessToken: string | null;
  user: AuthUser | null;
  status: AuthStatus;
  sessionExpiredMessage: string | null;
  setLoading: () => void;
  setAccessToken: (accessToken: string) => void;
  setAuthenticated: (accessToken: string, user: AuthUser) => void;
  setUser: (user: AuthUser) => void;
  clearSession: (expiredMessage?: string | null) => void;
  clearExpiredMessage: () => void;
}

export const useAuthStore = create<AuthStoreState>((set) => ({
  accessToken: null,
  user: null,
  status: 'idle',
  sessionExpiredMessage: null,
  setLoading: () => set({ status: 'loading' }),
  setAccessToken: (accessToken) => set({ accessToken }),
  setAuthenticated: (accessToken, user) =>
    set({
      accessToken,
      user,
      status: 'authenticated',
      sessionExpiredMessage: null,
    }),
  setUser: (user) => set({ user }),
  clearSession: (expiredMessage = null) =>
    set({
      accessToken: null,
      user: null,
      status: 'unauthenticated',
      sessionExpiredMessage: expiredMessage,
    }),
  clearExpiredMessage: () => set({ sessionExpiredMessage: null }),
}));

export function hasAnyRole(
  user: Pick<AuthUser, 'roles'> | null | undefined,
  allowedRoles?: readonly RoleCode[],
): boolean {
  if (!user) {
    return false;
  }
  if (!allowedRoles || allowedRoles.length === 0) {
    return true;
  }
  const roleSet = new Set(user.roles);
  return allowedRoles.some((role) => roleSet.has(role));
}
