export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function getValidationDetails(error: unknown): string[] {
  if (!(error instanceof ApiClientError) || !Array.isArray(error.details)) {
    return [];
  }
  return error.details.filter((item): item is string => typeof item === 'string');
}

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = 'An unexpected error occurred. Please try again.',
): string {
  if (!(error instanceof ApiClientError)) {
    if (error instanceof Error && error.message) {
      return error.message;
    }
    return fallback;
  }

  const validationDetails = getValidationDetails(error);
  if ((error.status === 400 || error.status === 422) && validationDetails.length > 0) {
    return validationDetails.join('. ');
  }

  switch (error.status) {
    case 401:
      return error.message || 'Authentication is required. Please sign in again.';
    case 403:
      return error.message || 'You do not have permission to perform this action.';
    case 404:
      return error.message || 'The requested record was not found.';
    case 409:
      return error.message || 'This change conflicts with the current record state.';
    case 429:
      return 'Too many requests. Please wait a moment and try again.';
    default:
      return error.status >= 500
        ? 'A server error occurred while processing your request. Please try again.'
        : error.message || fallback;
  }
}
