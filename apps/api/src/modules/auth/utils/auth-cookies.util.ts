import type { CookieOptions, Response } from 'express';

export const REFRESH_TOKEN_COOKIE_NAME = 'cms_refresh_token';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function buildRefreshCookieOptions(
  isProduction: boolean,
  refreshExpiresDays: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: REFRESH_COOKIE_PATH,
    maxAge: refreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

export function setRefreshTokenCookie(
  res: Response,
  token: string,
  isProduction: boolean,
  refreshExpiresDays: number,
): void {
  res.cookie(
    REFRESH_TOKEN_COOKIE_NAME,
    token,
    buildRefreshCookieOptions(isProduction, refreshExpiresDays),
  );
}

export function clearRefreshTokenCookie(res: Response, isProduction: boolean): void {
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: REFRESH_COOKIE_PATH,
  });
}
