import { DocumentFieldType } from '@decabill/documents-api';
import { outputFormatter } from '@forepath/shared/backend/util-i18n';
import { BadRequestException } from '@nestjs/common';

import {
  DOCUMENT_SIGNING_LOCATION_MAX_LENGTH,
  DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH,
} from '../constants/document-signing.constants';
import type { FieldValues, FieldValuesInput } from '../types/document-signatures.types';

/** Value stored in the evidence hash for image fields (signature, initials). */
const IMAGE_FIELD_VALUE = 'signed';

/**
 * Values of the party's fields: signature / initials need their image, dates are the signing date (document
 * language, signer time zone), names default to the party name, locations to the given location, checkboxes are
 * `true` / `false` (required ones must be checked), texts at most 500 characters. Unknown keys are rejected.
 */
export function resolveFieldValues(input: FieldValuesInput): FieldValues {
  const { fields, given, location, language, signedAt } = input;
  const byKey = new Map(fields.map((field) => [field.fieldKey, field]));

  for (const key of Object.keys(given)) {
    if (!byKey.has(key)) {
      throw new BadRequestException(`Unknown field ${key}`);
    }
  }

  const stored: Record<string, string | null> = {};
  const hashed: Record<string, string> = {};
  const text = (key: string): string | null => {
    const value = given[key];

    if (value === undefined || value === null) return null;

    if (typeof value !== 'string') throw new BadRequestException(`Field ${key} must be text`);

    return value.trim() || null;
  };

  for (const field of fields) {
    const key = field.fieldKey;
    let value: string | null;

    switch (field.type) {
      case DocumentFieldType.SIGNATURE:

      case DocumentFieldType.INITIALS: {
        const hasImage = field.type === DocumentFieldType.SIGNATURE ? input.hasSignature : input.hasInitials;

        if (!hasImage && field.required) {
          throw new BadRequestException(
            field.type === DocumentFieldType.SIGNATURE ? 'signatureImage is required' : 'initialsImage is required',
          );
        }

        stored[key] = null;
        hashed[key] = hasImage ? IMAGE_FIELD_VALUE : '';
        continue;
      }

      case DocumentFieldType.DATE:
        value = outputFormatter(language).date(signedAt, input.timeZone);
        break;
      case DocumentFieldType.LOCATION:
        value = (text(key) ?? location)?.slice(0, DOCUMENT_SIGNING_LOCATION_MAX_LENGTH) ?? null;
        break;
      case DocumentFieldType.NAME:
        value = (text(key) ?? input.partyName).slice(0, DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH);
        break;

      case DocumentFieldType.CHECKBOX: {
        const raw = given[key];
        const checked = raw === true || raw === 'true';

        if (raw !== undefined && raw !== null && typeof raw !== 'boolean' && raw !== 'true' && raw !== 'false') {
          throw new BadRequestException(`Field ${key} must be true or false`);
        }

        if (field.required && !checked) {
          throw new BadRequestException(`Field ${key} must be checked`);
        }

        value = checked ? 'true' : 'false';
        break;
      }

      case DocumentFieldType.TEXT:

      default: {
        value = text(key);

        if (value && value.length > DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH) {
          throw new BadRequestException(
            `Field ${key} must not exceed ${DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH} characters`,
          );
        }
      }
    }

    if (field.required && !value) {
      throw new BadRequestException(`Field ${key} is required`);
    }

    stored[key] = value;
    hashed[key] = value ?? '';
  }

  return { stored, hashed };
}
