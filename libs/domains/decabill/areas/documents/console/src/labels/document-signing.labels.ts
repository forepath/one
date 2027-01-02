import type {
  DocumentStatus,
  DocumentFieldType,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '@decabill/documents-api';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

/** Label of a document status (signing lifecycle). */
export function documentStatusLabel(status: DocumentStatus | string): string {
  switch (status) {
    case 'draft':
      return $localize`:@@documents-signing-statusDraft:Draft`;
    case 'in_progress':
      return $localize`:@@documents-signing-statusInProgress:Awaiting signatures`;
    case 'completing':
      return $localize`:@@documents-signing-statusCompleting:Completing`;
    case 'completed':
      return $localize`:@@documents-signing-statusCompleted:Completed`;
    case 'declined':
      return $localize`:@@documents-signing-statusDeclined:Declined`;
    case 'voided':
      return $localize`:@@documents-signing-statusVoided:Voided`;
    case 'expired':
      return $localize`:@@documents-signing-statusExpired:Expired`;
    default:
      return status;
  }
}

export function documentStatusTone(status: DocumentStatus | string): FpcBadgeTone {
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

export function documentPartyStatusLabel(status: DocumentPartyStatus | string): string {
  switch (status) {
    case 'pending':
      return $localize`:@@documents-signing-partyPending:Waiting`;
    case 'invited':
      return $localize`:@@documents-signing-partyInvited:Invited`;
    case 'viewed':
      return $localize`:@@documents-signing-partyViewed:Viewed`;
    case 'signed':
      return $localize`:@@documents-signing-partySigned:Signed`;
    case 'declined':
      return $localize`:@@documents-signing-partyDeclined:Declined`;
    case 'replaced':
      return $localize`:@@documents-signing-partyReplaced:Replaced`;
    default:
      return status;
  }
}

export function documentPartyStatusTone(status: DocumentPartyStatus | string): FpcBadgeTone {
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

export function documentPartyKindLabel(kind: DocumentPartyKind | string): string {
  switch (kind) {
    case 'employee':
      return $localize`:@@documents-signing-kindEmployee:Employee`;
    case 'customer':
      return $localize`:@@documents-signing-kindCustomer:Customer`;
    case 'external':
      return $localize`:@@documents-signing-kindExternal:External`;
    default:
      return kind;
  }
}

export function documentFieldTypeLabel(type: DocumentFieldType | string): string {
  switch (type) {
    case 'signature':
      return $localize`:@@documents-signing-fieldSignature:Signature`;
    case 'initials':
      return $localize`:@@documents-signing-fieldInitials:Initials`;
    case 'date':
      return $localize`:@@documents-signing-fieldDate:Date`;
    case 'location':
      return $localize`:@@documents-signing-fieldLocation:Place`;
    case 'name':
      return $localize`:@@documents-signing-fieldName:Name`;
    case 'text':
      return $localize`:@@documents-signing-fieldText:Text`;
    case 'checkbox':
      return $localize`:@@documents-signing-fieldCheckbox:Checkbox`;
    default:
      return type;
  }
}

/** Bootstrap icon of a field type. */
export function documentFieldTypeIcon(type: DocumentFieldType | string): string {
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
