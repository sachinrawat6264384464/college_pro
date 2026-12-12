import type { RoleCode } from '@cms/shared';

export interface RequestClientMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface AccessTokenPayload {
  sub: string;
  inst: string;
  sid: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  inst: string;
  sid: string;
  jti: string;
  type: 'refresh';
}

export interface AuthUserSummary {
  id: string;
  institutionId: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  roles: RoleCode[];
  lastLoginAt: Date | null;
}

export interface LoginResult {
  accessToken: string;
  expiresIn: string;
  refreshToken: string;
  user: AuthUserSummary;
}

export interface RefreshResult {
  accessToken: string;
  expiresIn: string;
  refreshToken: string;
}
