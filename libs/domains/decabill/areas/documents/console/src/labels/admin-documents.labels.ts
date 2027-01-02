import type {
  DocumentEventType,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '@decabill/documents-api';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

export function adminDocumentStatusLabel(status: DocumentStatus): string {
  switch (status) {
    case 'draft':
      return $localize`:@@documents-admin-statusDraft:Draft`;
    case 'in_progress':
      return $localize`:@@documents-admin-statusInProgress:Out for signature`;
    case 'completing':
      return $localize`:@@documents-admin-statusCompleting:Completing`;
    case 'completed':
      return $localize`:@@documents-admin-statusCompleted:Completed`;
    case 'declined':
      return $localize`:@@documents-admin-statusDeclined:Declined`;
    case 'voided':
      return $localize`:@@documents-admin-statusVoided:Voided`;
    case 'expired':
      return $localize`:@@documents-admin-statusExpired:Expired`;
  }
}

export function adminDocumentStatusTone(status: DocumentStatus): FpcBadgeTone {
  switch (status) {
    case 'draft':
      return 'info';
    case 'in_progress':
    case 'completing':
      return 'warning';
    case 'completed':
      return 'success';
    case 'declined':
    case 'expired':
      return 'danger';
    case 'voided':
      return 'neutral';
  }
}

const STATUS_ICONS: Record<DocumentStatus, string> = {
  draft: 'pencil-square',
  in_progress: 'hourglass-split',
  completing: 'arrow-repeat',
  completed: 'check-circle-fill',
  declined: 'x-circle',
  voided: 'slash-circle',
  expired: 'clock',
};

export function adminDocumentState(status: DocumentStatus): FpcTableState {
  return { label: adminDocumentStatusLabel(status), tone: adminDocumentStatusTone(status), icon: STATUS_ICONS[status] };
}

export function adminDocumentPartyKindLabel(kind: DocumentPartyKind): string {
  switch (kind) {
    case 'employee':
      return $localize`:@@documents-admin-kindEmployee:Employee`;
    case 'customer':
      return $localize`:@@documents-admin-kindCustomer:Customer`;
    case 'external':
      return $localize`:@@documents-admin-kindExternal:External`;
  }
}

export function adminDocumentPartyActionLabel(action: DocumentPartyAction): string {
  return action === 'sign'
    ? $localize`:@@documents-admin-actionSign:Signs`
    : $localize`:@@documents-admin-actionCc:Receives a copy`;
}

export function adminDocumentPartyStatusLabel(status: DocumentPartyStatus): string {
  switch (status) {
    case 'pending':
      return $localize`:@@documents-admin-partyPending:Waiting`;
    case 'invited':
      return $localize`:@@documents-admin-partyInvited:Invited`;
    case 'viewed':
      return $localize`:@@documents-admin-partyViewed:Viewed`;
    case 'signed':
      return $localize`:@@documents-admin-partySigned:Signed`;
    case 'declined':
      return $localize`:@@documents-admin-partyDeclined:Declined`;
    case 'replaced':
      return $localize`:@@documents-admin-partyReplaced:Replaced`;
  }
}

export function adminDocumentPartyStatusColor(
  status: DocumentPartyStatus,
): 'success' | 'warning' | 'danger' | 'secondary' | 'info' {
  switch (status) {
    case 'signed':
      return 'success';
    case 'invited':
    case 'viewed':
      return 'warning';
    case 'declined':
      return 'danger';
    case 'pending':
      return 'info';
    case 'replaced':
      return 'secondary';
  }
}

export function adminDocumentMethodLabel(method: DocumentSignatureMethod): string {
  return method === 'paper'
    ? $localize`:@@documents-admin-methodPaper:On paper`
    : $localize`:@@documents-admin-methodElectronic:Electronic`;
}

export function adminDocumentAuthMethodLabel(method: DocumentSignerAuthMethod): string {
  switch (method) {
    case 'step_up':
      return $localize`:@@documents-admin-authStepUp:Password and second factor`;
    case 'email_code':
      return $localize`:@@documents-admin-authEmailCode:Email code`;
    case 'employee_upload':
      return $localize`:@@documents-admin-authEmployeeUpload:Uploaded by an employee`;
  }
}

export function adminDocumentLinkTypeLabel(type: DocumentLinkType): string {
  switch (type) {
    case 'customer_profile':
      return $localize`:@@documents-admin-linkCustomerProfile:Customer`;
    case 'supplier_profile':
      return $localize`:@@documents-admin-linkSupplierProfile:Supplier`;
    case 'employee_profile':
      return $localize`:@@documents-admin-linkEmployeeProfile:Employee`;
    case 'offer':
      return $localize`:@@documents-admin-linkOffer:Offer`;
    case 'subscription':
      return $localize`:@@documents-admin-linkSubscription:Subscription`;
    case 'article_order':
      return $localize`:@@documents-admin-linkArticleOrder:Order`;
    case 'shipment':
      return $localize`:@@documents-admin-linkShipment:Shipment`;
    case 'invoice':
      return $localize`:@@documents-admin-linkInvoice:Invoice`;
    case 'project':
      return $localize`:@@documents-admin-linkProject:Project`;
    case 'project_ticket':
      return $localize`:@@documents-admin-linkProjectTicket:Project ticket`;
    case 'supplier_contract':
      return $localize`:@@documents-admin-linkSupplierContract:Supplier contract`;
    case 'customer_reference':
      return $localize`:@@documents-admin-linkCustomerReference:Customer reference`;
    case 'vehicle':
      return $localize`:@@documents-admin-linkVehicle:Vehicle`;
    case 'inventory_lending':
      return $localize`:@@documents-admin-linkInventoryLending:Lending`;
  }
}

export function adminDocumentEventLabel(type: DocumentEventType): string {
  switch (type) {
    case 'created':
      return $localize`:@@documents-admin-eventCreated:Created`;
    case 'updated':
      return $localize`:@@documents-admin-eventUpdated:Changed`;
    case 'sent':
      return $localize`:@@documents-admin-eventSent:Sent for signature`;
    case 'invited':
      return $localize`:@@documents-admin-eventInvited:Invitation sent`;
    case 'reminded':
      return $localize`:@@documents-admin-eventReminded:Reminder sent`;
    case 'viewed':
      return $localize`:@@documents-admin-eventViewed:Opened`;
    case 'code_sent':
      return $localize`:@@documents-admin-eventCodeSent:Signing code sent`;
    case 'code_verified':
      return $localize`:@@documents-admin-eventCodeVerified:Signing code confirmed`;
    case 'code_failed':
      return $localize`:@@documents-admin-eventCodeFailed:Wrong signing code`;
    case 'signed':
      return $localize`:@@documents-admin-eventSigned:Signed`;
    case 'paper_uploaded':
      return $localize`:@@documents-admin-eventPaperUploaded:Paper signature uploaded`;
    case 'declined':
      return $localize`:@@documents-admin-eventDeclined:Declined`;
    case 'party_replaced':
      return $localize`:@@documents-admin-eventPartyReplaced:Party replaced`;
    case 'voided':
      return $localize`:@@documents-admin-eventVoided:Voided`;
    case 'expired':
      return $localize`:@@documents-admin-eventExpired:Expired`;
    case 'completed':
      return $localize`:@@documents-admin-eventCompleted:Completed`;
    case 'delivered':
      return $localize`:@@documents-admin-eventDelivered:Copy sent`;
  }
}

const BADGE_COLORS = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'info',
  neutral: 'secondary',
  primary: 'primary',
  dark: 'dark',
} as const;

/** Colour of the state as badge. */
export function adminDocumentBadgeColor(
  status: Parameters<typeof adminDocumentStatusTone>[0],
): (typeof BADGE_COLORS)[keyof typeof BADGE_COLORS] {
  return BADGE_COLORS[adminDocumentStatusTone(status)];
}
