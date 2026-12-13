export function getSafeRedirectPath(rawNext: string | null | undefined, fallback = '/dashboard'): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return fallback;
  }
  return rawNext;
}
