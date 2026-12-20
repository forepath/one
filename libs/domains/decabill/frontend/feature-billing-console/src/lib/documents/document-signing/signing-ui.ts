import type {
  DocumentSigningDocumentStatus,
  DocumentSigningField,
  DocumentSigningFieldType,
  DocumentSigningPartyKind,
  DocumentSigningPartyStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

/** Label of a document status (signing lifecycle). */
export function documentStatusLabel(status: DocumentSigningDocumentStatus | string): string {
  switch (status) {
    case 'draft':
      return $localize`:@@featureDocumentSigning-statusDraft:Draft`;
    case 'in_progress':
      return $localize`:@@featureDocumentSigning-statusInProgress:Awaiting signatures`;
    case 'completing':
      return $localize`:@@featureDocumentSigning-statusCompleting:Completing`;
    case 'completed':
      return $localize`:@@featureDocumentSigning-statusCompleted:Completed`;
    case 'declined':
      return $localize`:@@featureDocumentSigning-statusDeclined:Declined`;
    case 'voided':
      return $localize`:@@featureDocumentSigning-statusVoided:Voided`;
    case 'expired':
      return $localize`:@@featureDocumentSigning-statusExpired:Expired`;
    default:
      return status;
  }
}

export function documentStatusTone(status: DocumentSigningDocumentStatus | string): FpcBadgeTone {
  switch (status) {
    case 'completed':
      return 'success';
    case 'in_progress':
    case 'completing':
      return 'primary';
    case 'declined':
      return 'danger';
    case 'voided':
    case 'expired':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function documentPartyStatusLabel(status: DocumentSigningPartyStatus | string): string {
  switch (status) {
    case 'pending':
      return $localize`:@@featureDocumentSigning-partyPending:Waiting`;
    case 'invited':
      return $localize`:@@featureDocumentSigning-partyInvited:Invited`;
    case 'viewed':
      return $localize`:@@featureDocumentSigning-partyViewed:Viewed`;
    case 'signed':
      return $localize`:@@featureDocumentSigning-partySigned:Signed`;
    case 'declined':
      return $localize`:@@featureDocumentSigning-partyDeclined:Declined`;
    case 'replaced':
      return $localize`:@@featureDocumentSigning-partyReplaced:Replaced`;
    default:
      return status;
  }
}

export function documentPartyStatusTone(status: DocumentSigningPartyStatus | string): FpcBadgeTone {
  switch (status) {
    case 'signed':
      return 'success';
    case 'declined':
      return 'danger';
    case 'invited':
    case 'viewed':
      return 'primary';
    default:
      return 'neutral';
  }
}

export function documentPartyKindLabel(kind: DocumentSigningPartyKind | string): string {
  switch (kind) {
    case 'employee':
      return $localize`:@@featureDocumentSigning-kindEmployee:Employee`;
    case 'customer':
      return $localize`:@@featureDocumentSigning-kindCustomer:Customer`;
    case 'external':
      return $localize`:@@featureDocumentSigning-kindExternal:External`;
    default:
      return kind;
  }
}

export function documentFieldTypeLabel(type: DocumentSigningFieldType | string): string {
  switch (type) {
    case 'signature':
      return $localize`:@@featureDocumentSigning-fieldSignature:Signature`;
    case 'initials':
      return $localize`:@@featureDocumentSigning-fieldInitials:Initials`;
    case 'date':
      return $localize`:@@featureDocumentSigning-fieldDate:Date`;
    case 'location':
      return $localize`:@@featureDocumentSigning-fieldLocation:Place`;
    case 'name':
      return $localize`:@@featureDocumentSigning-fieldName:Name`;
    case 'text':
      return $localize`:@@featureDocumentSigning-fieldText:Text`;
    case 'checkbox':
      return $localize`:@@featureDocumentSigning-fieldCheckbox:Checkbox`;
    default:
      return type;
  }
}

/** Bootstrap icon of a field type. */
export function documentFieldTypeIcon(type: DocumentSigningFieldType | string): string {
  switch (type) {
    case 'signature':
      return 'pen';
    case 'initials':
      return 'type';
    case 'date':
      return 'calendar-event';
    case 'location':
      return 'geo-alt';
    case 'name':
      return 'person';
    case 'checkbox':
      return 'check-square';
    default:
      return 'input-cursor-text';
  }
}

/** IANA time zone of the browser (sent with signatures; falls back to UTC). */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Values the signer enters for the own fields (signature images are party-wide, not per field). */
export interface SigningFieldValues {
  /** Text / name values by field key. */
  text: Record<string, string>;
  /** Checkbox states by field key. */
  checked: Record<string, boolean>;
  signatureImage: string | null;
  initialsImage: string | null;
  location: string;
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

/** Saves a downloaded file. */
export function saveDocumentBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
