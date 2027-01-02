import { BadRequestException, ConflictException } from '@nestjs/common';

/** Client error with a code the console localizes. */
export function alertConflict(code: string, message: string): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message });
}

/** The same for input that is not valid. */
export function alertBadRequest(code: string, message: string): BadRequestException {
  return new BadRequestException({ statusCode: 400, error: 'Bad Request', code, message });
}
