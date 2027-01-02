import { HttpException } from '@nestjs/common';

export function errorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();

    if (typeof response === 'object' && response && 'message' in response) {
      const message = (response as { message: unknown }).message;

      return Array.isArray(message) ? message.join('; ') : String(message);
    }

    return error.message;
  }

  return error instanceof Error ? error.message : String(error);
}
