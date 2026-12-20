import type {
  AdminDocumentEventType,
  AdminDocumentLinkType,
  AdminDocumentPartyAction,
  AdminDocumentPartyKind,
  AdminDocumentPartyStatus,
  AdminDocumentSignatureMethod,
  AdminDocumentSignerAuthMethod,
  AdminDocumentStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

export function adminDocumentStatusLabel(status: AdminDocumentStatus): string {
  switch (status) {
    case 'draft':
      return $localize`:@@featureDocumentsAdmin-statusDraft:Draft`;
    case 'in_progress':
      return $localize`:@@featureDocumentsAdmin-statusInProgress:Out for signature`;
    case 'completing':
      return $localize`:@@featureDocumentsAdmin-statusCompleting:Completing`;
    case 'completed':
      return $localize`:@@featureDocumentsAdmin-statusCompleted:Completed`;
    case 'declined':
      return $localize`:@@featureDocumentsAdmin-statusDeclined:Declined`;
    case 'voided':
      return $localize`:@@featureDocumentsAdmin-statusVoided:Voided`;
    case 'expired':
      return $localize`:@@featureDocumentsAdmin-statusExpired:Expired`;
  }
}

export function adminDocumentStatusTone(status: AdminDocumentStatus): FpcBadgeTone {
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

const STATUS_ICONS: Record<AdminDocumentStatus, string> = {
  draft: 'pencil-square',
  in_progress: 'hourglass-split',
  completing: 'arrow-repeat',
  completed: 'check-circle-fill',
  declined: 'x-circle',
  voided: 'slash-circle',
  expired: 'clock',
};

export function adminDocumentState(status: AdminDocumentStatus): FpcTableState {
  return { label: adminDocumentStatusLabel(status), tone: adminDocumentStatusTone(status), icon: STATUS_ICONS[status] };
}

export function adminDocumentPartyKindLabel(kind: AdminDocumentPartyKind): string {
  switch (kind) {
    case 'employee':
      return $localize`:@@featureDocumentsAdmin-kindEmployee:Employee`;
    case 'customer':
      return $localize`:@@featureDocumentsAdmin-kindCustomer:Customer`;
    case 'external':
      return $localize`:@@featureDocumentsAdmin-kindExternal:External`;
  }
}

export function adminDocumentPartyActionLabel(action: AdminDocumentPartyAction): string {
  return action === 'sign'
    ? $localize`:@@featureDocumentsAdmin-actionSign:Signs`
    : $localize`:@@featureDocumentsAdmin-actionCc:Receives a copy`;
}

export function adminDocumentPartyStatusLabel(status: AdminDocumentPartyStatus): string {
  switch (status) {
    case 'pending':
      return $localize`:@@featureDocumentsAdmin-partyPending:Waiting`;
    case 'invited':
      return $localize`:@@featureDocumentsAdmin-partyInvited:Invited`;
    case 'viewed':
      return $localize`:@@featureDocumentsAdmin-partyViewed:Viewed`;
    case 'signed':
      return $localize`:@@featureDocumentsAdmin-partySigned:Signed`;
    case 'declined':
      return $localize`:@@featureDocumentsAdmin-partyDeclined:Declined`;
    case 'replaced':
      return $localize`:@@featureDocumentsAdmin-partyReplaced:Replaced`;
  }
}

export function adminDocumentPartyStatusColor(
  status: AdminDocumentPartyStatus,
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

export function adminDocumentMethodLabel(method: AdminDocumentSignatureMethod): string {
  return method === 'paper'
    ? $localize`:@@featureDocumentsAdmin-methodPaper:On paper`
    : $localize`:@@featureDocumentsAdmin-methodElectronic:Electronic`;
}

export function adminDocumentAuthMethodLabel(method: AdminDocumentSignerAuthMethod): string {
  switch (method) {
    case 'step_up':
      return $localize`:@@featureDocumentsAdmin-authStepUp:Password and second factor`;
    case 'email_code':
      return $localize`:@@featureDocumentsAdmin-authEmailCode:Email code`;
    case 'employee_upload':
      return $localize`:@@featureDocumentsAdmin-authEmployeeUpload:Uploaded by an employee`;
  }
}

export function adminDocumentLinkTypeLabel(type: AdminDocumentLinkType): string {
  switch (type) {
    case 'customer_profile':
      return $localize`:@@featureDocumentsAdmin-linkCustomerProfile:Customer`;
    case 'supplier_profile':
      return $localize`:@@featureDocumentsAdmin-linkSupplierProfile:Supplier`;
    case 'employee_profile':
      return $localize`:@@featureDocumentsAdmin-linkEmployeeProfile:Employee`;
    case 'offer':
      return $localize`:@@featureDocumentsAdmin-linkOffer:Offer`;
    case 'subscription':
      return $localize`:@@featureDocumentsAdmin-linkSubscription:Subscription`;
    case 'article_order':
      return $localize`:@@featureDocumentsAdmin-linkArticleOrder:Order`;
    case 'shipment':
      return $localize`:@@featureDocumentsAdmin-linkShipment:Shipment`;
    case 'invoice':
      return $localize`:@@featureDocumentsAdmin-linkInvoice:Invoice`;
    case 'project':
      return $localize`:@@featureDocumentsAdmin-linkProject:Project`;
    case 'project_ticket':
      return $localize`:@@featureDocumentsAdmin-linkProjectTicket:Project ticket`;
    case 'supplier_contract':
      return $localize`:@@featureDocumentsAdmin-linkSupplierContract:Supplier contract`;
    case 'customer_reference':
      return $localize`:@@featureDocumentsAdmin-linkCustomerReference:Customer reference`;
    case 'vehicle':
      return $localize`:@@featureDocumentsAdmin-linkVehicle:Vehicle`;
    case 'inventory_lending':
      return $localize`:@@featureDocumentsAdmin-linkInventoryLending:Lending`;
  }
}

export function adminDocumentEventLabel(type: AdminDocumentEventType): string {
  switch (type) {
    case 'created':
      return $localize`:@@featureDocumentsAdmin-eventCreated:Created`;
    case 'updated':
      return $localize`:@@featureDocumentsAdmin-eventUpdated:Changed`;
    case 'sent':
      return $localize`:@@featureDocumentsAdmin-eventSent:Sent for signature`;
    case 'invited':
      return $localize`:@@featureDocumentsAdmin-eventInvited:Invitation sent`;
    case 'reminded':
      return $localize`:@@featureDocumentsAdmin-eventReminded:Reminder sent`;
    case 'viewed':
      return $localize`:@@featureDocumentsAdmin-eventViewed:Opened`;
    case 'code_sent':
      return $localize`:@@featureDocumentsAdmin-eventCodeSent:Signing code sent`;
    case 'code_verified':
      return $localize`:@@featureDocumentsAdmin-eventCodeVerified:Signing code confirmed`;
    case 'code_failed':
      return $localize`:@@featureDocumentsAdmin-eventCodeFailed:Wrong signing code`;
    case 'signed':
      return $localize`:@@featureDocumentsAdmin-eventSigned:Signed`;
    case 'paper_uploaded':
      return $localize`:@@featureDocumentsAdmin-eventPaperUploaded:Paper signature uploaded`;
    case 'declined':
      return $localize`:@@featureDocumentsAdmin-eventDeclined:Declined`;
    case 'party_replaced':
      return $localize`:@@featureDocumentsAdmin-eventPartyReplaced:Party replaced`;
    case 'voided':
      return $localize`:@@featureDocumentsAdmin-eventVoided:Voided`;
    case 'expired':
      return $localize`:@@featureDocumentsAdmin-eventExpired:Expired`;
    case 'completed':
      return $localize`:@@featureDocumentsAdmin-eventCompleted:Completed`;
    case 'delivered':
      return $localize`:@@featureDocumentsAdmin-eventDelivered:Copy sent`;
  }
}
