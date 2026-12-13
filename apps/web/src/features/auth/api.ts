import { apiFetch } from '@/lib/api-client';
import type { AuthUser } from '@/stores/auth-store';

export interface LoginRequestPayload {
  email: string;
  password: string;
  institutionCode?: string;
}

export interface LoginResponseData {
  accessToken: string;
  expiresIn: string;
  user: AuthUser;
}

export interface ForgotPasswordRequestPayload {
  email: string;
  institutionCode?: string;
}

export interface ResetPasswordRequestPayload {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequestPayload {
  currentPassword: string;
  newPassword: string;
}

export interface AuthSessionItem {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isCurrent: boolean;
}

export const authApi = {
  async login(payload: LoginRequestPayload): Promise<LoginResponseData> {
    const body: LoginRequestPayload = {
      email: payload.email.trim(),
      password: payload.password,
      ...(payload.institutionCode?.trim()
        ? { institutionCode: payload.institutionCode.trim() }
        : {}),
    };
    const res = await apiFetch<LoginResponseData>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuth: true,
    });
    return res.data;
  },

  async logout(): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>('/auth/logout', {
      method: 'POST',
      retryOn401: false,
    });
    return res.data;
  },

  async getMe(): Promise<AuthUser> {
    const res = await apiFetch<AuthUser>('/auth/me');
    return res.data;
  },

  async listSessions(): Promise<AuthSessionItem[]> {
    const res = await apiFetch<AuthSessionItem[]>('/auth/sessions');
    return res.data;
  },

  async revokeSession(sessionId: string): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>(`/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
    return res.data;
  },

  async revokeAllSessions(): Promise<{ message: string; revokedCount: number }> {
    const res = await apiFetch<{ message: string; revokedCount: number }>(
      '/auth/sessions/revoke-all',
      { method: 'POST' },
    );
    return res.data;
  },

  async forgotPassword(payload: ForgotPasswordRequestPayload): Promise<{ message: string }> {
    const body: ForgotPasswordRequestPayload = {
      email: payload.email.trim(),
      ...(payload.institutionCode?.trim()
        ? { institutionCode: payload.institutionCode.trim() }
        : {}),
    };
    const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuth: true,
    });
    return res.data;
  },

  async resetPassword(payload: ResetPasswordRequestPayload): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        token: payload.token.trim(),
        newPassword: payload.newPassword,
      }),
      skipAuth: true,
    });
    return res.data;
  },

  async changePassword(payload: ChangePasswordRequestPayload): Promise<{ message: string }> {
    const res = await apiFetch<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },
};
