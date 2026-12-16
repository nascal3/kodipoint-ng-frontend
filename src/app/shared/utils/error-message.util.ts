import { HttpErrorResponse } from '@angular/common/http';

export function isForbiddenError(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 403;
}

export function getErrorMessage(
  error: unknown,
  fallback: string,
  forbiddenMessage = 'You do not have permission to perform this action.',
): string {
  if (error instanceof HttpErrorResponse) {
    const serverMessage = (error.error as { message?: unknown } | null | undefined)?.message;
    if (typeof serverMessage === 'string' && serverMessage.length > 0) {
      return serverMessage;
    }
    if (error.status === 403) {
      return forbiddenMessage;
    }
  }
  return fallback;
}
