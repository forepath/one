import { hasForbiddenNameCharacters } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

/** Name of a rule, channel or preset as stored: trimmed, not empty, without control characters and line breaks. */
export function normalizeAlertName(name: string): string {
  const trimmed = name.trim();

  if (!trimmed || hasForbiddenNameCharacters(trimmed)) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'invalid_name',
      message: 'The name must not be empty or contain control characters or line breaks',
    });
  }

  return trimmed;
}
