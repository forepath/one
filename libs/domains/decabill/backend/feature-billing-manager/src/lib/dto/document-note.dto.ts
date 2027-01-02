import { DOCUMENT_NOTE_MAX_LENGTH } from '@decabill/documents-api';
import { applyDecorators } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Optional document note (invoice, credit note, offer). Omitted / null / blank means "no note"; the value is
 * normalized with `normalizeDocumentNote` before it is stored.
 */
export function IsOptionalDocumentNote(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsString({ message: 'note must be a string' }),
    MaxLength(DOCUMENT_NOTE_MAX_LENGTH, { message: `note must be at most ${DOCUMENT_NOTE_MAX_LENGTH} characters` }),
  );
}
