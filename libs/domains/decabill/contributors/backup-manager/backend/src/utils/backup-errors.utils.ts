import { BadRequestException, ConflictException } from '@nestjs/common';

export function failTargetField(field: string, message: string): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', code: 'invalid_target', field, message });
}

/** Client error with a code the console localizes. */
export function backupConflict(code: string, message: string): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
