import { HttpException } from '@nestjs/common';

/** Message for customers: only the texts of HTTP errors (meant for clients); anything else stays in the log. */
export function customerMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    const message =
      typeof response === 'string' ? response : (response as { message?: string | string[] } | undefined)?.message;

    return (Array.isArray(message) ? message.join('; ') : message) || error.message;
  }

  return 'The order could not be placed: try again later or contact us';
}
