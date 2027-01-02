import { type DocumentSigningField } from '@decabill/documents-api';

import type { SigningFieldValues } from '../types/signing-fields.types';

/** IANA time zone of the browser (sent with signatures; falls back to UTC). */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** A required own field still lacks its value. */
export function isSigningFieldMissing(field: DocumentSigningField, values: SigningFieldValues): boolean {
  if (!field.required) return false;

  switch (field.type) {
    case 'signature':
      return !values.signatureImage;
    case 'initials':
      return !values.initialsImage;
    case 'checkbox':
      return values.checked[field.key] !== true;
    case 'location':
      return !(values.text[field.key]?.trim() || values.location.trim());
    case 'text':
      return !values.text[field.key]?.trim();
    // Name defaults to the party name; date is set when signing.
    default:
      return false;
  }
}

/** Field values of the sign request (text, name, location: string; checkbox: boolean). */
export function signingFieldPayload(
  fields: readonly DocumentSigningField[],
  values: SigningFieldValues,
): Record<string, string | boolean> {
  const payload: Record<string, string | boolean> = {};

  for (const field of fields) {
    if (field.type === 'checkbox') {
      payload[field.key] = values.checked[field.key] === true;
    } else if (field.type === 'text' || field.type === 'name' || field.type === 'location') {
      const value = values.text[field.key]?.trim();

      if (value) payload[field.key] = value;
    }
  }

  return payload;
}
