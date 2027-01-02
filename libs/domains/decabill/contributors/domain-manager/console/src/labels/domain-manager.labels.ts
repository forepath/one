import { fpcCopyIdMenuItem, type FpcMenuItem } from '@forepath/shared/frontend/ui-components';

import type {
  DomainAction,
  DomainAvailability,
  DomainContactRole,
  DomainOperationKind,
  DomainOperationStatus,
  DomainStatus,
} from '../types/domain-manager.types';

export const DOMAIN_OPEN_LABEL = $localize`:@@domain-manager-list-open:Open`;
export const DOMAIN_EDIT_LABEL = $localize`:@@domain-manager-list-edit:Edit`;
export const DOMAIN_DELETE_LABEL = $localize`:@@domain-manager-list-delete:Delete`;

export const DOMAIN_ROLE_LABELS: Readonly<Record<DomainContactRole, string>> = {
  owner: $localize`:@@domain-manager-roleOwner:Owner`,
  admin: $localize`:@@domain-manager-roleAdmin:Administrative`,
  tech: $localize`:@@domain-manager-roleTech:Technical`,
  billing: $localize`:@@domain-manager-roleBilling:Billing`,
};

export const DOMAIN_HISTORY_LABEL = $localize`:@@domain-manager-historyTitle:History`;
export const DOMAIN_CHANGE_NAMESERVERS_LABEL = $localize`:@@domain-manager-changeNameservers:Change nameservers`;
export const DOMAIN_CHANGE_CONTACTS_LABEL = $localize`:@@domain-manager-changeContacts:Change contacts`;
export const DOMAIN_RETRY_LABEL = $localize`:@@domain-manager-retry:Try again`;

/** Ids are never shown, only copied. */
export const copyDomainIdItem = (): FpcMenuItem => fpcCopyIdMenuItem($localize`:@@domain-manager-list-copyId:Copy ID`);

export function domainStatusLabel(status: DomainStatus): string {
  switch (status) {
    case 'ordered':
      return $localize`:@@domain-manager-statusOrdered:Ordered`;
    case 'pending':
      return $localize`:@@domain-manager-statusPending:In progress`;
    case 'active':
      return $localize`:@@domain-manager-statusActive:Active`;
    case 'failed':
      return $localize`:@@domain-manager-statusFailed:Refused`;
    case 'expired':
      return $localize`:@@domain-manager-statusExpired:Expired`;
    case 'redemption':
      return $localize`:@@domain-manager-statusRedemption:Expired (recoverable)`;
    case 'transferring_out':
      return $localize`:@@domain-manager-statusTransferringOut:Moving away`;
    default:
      return $localize`:@@domain-manager-statusEnded:Ended`;
  }
}

export function domainActionLabel(action: DomainAction): string {
  switch (action) {
    case 'transfer':
      return $localize`:@@domain-manager-actionTransfer:Transfer a domain to us`;
    case 'connect':
      return $localize`:@@domain-manager-actionConnect:Connect a domain from your account`;
    default:
      return $localize`:@@domain-manager-actionRegister:Register a new domain`;
  }
}

export function domainOperationLabel(kind: DomainOperationKind): string {
  switch (kind) {
    case 'transfer':
      return $localize`:@@domain-manager-operationTransfer:Transfer`;
    case 'renew':
      return $localize`:@@domain-manager-operationRenew:Renewal`;
    case 'owner_change':
      return $localize`:@@domain-manager-operationOwnerChange:Change of owner`;
    default:
      return $localize`:@@domain-manager-operationRegister:Registration`;
  }
}

export function domainOperationStatusLabel(status: DomainOperationStatus): string {
  switch (status) {
    case 'succeeded':
      return $localize`:@@domain-manager-operationSucceeded:Done`;
    case 'failed':
      return $localize`:@@domain-manager-operationFailed:Refused`;
    case 'unclear':
      return $localize`:@@domain-manager-operationUnclear:Being checked`;
    default:
      return $localize`:@@domain-manager-operationWaiting:In progress`;
  }
}

export function domainAvailabilityLabel(availability: DomainAvailability): string {
  switch (availability) {
    case 'available':
      return $localize`:@@domain-manager-availabilityAvailable:Available`;
    case 'taken':
      return $localize`:@@domain-manager-availabilityTaken:Already registered`;
    case 'premium':
      return $localize`:@@domain-manager-availabilityPremium:Premium domain (not offered)`;
    case 'unsupported':
      return $localize`:@@domain-manager-availabilityUnsupported:This ending is not offered`;
    case 'invalid':
      return $localize`:@@domain-manager-availabilityInvalid:Not a valid domain`;
    default:
      return $localize`:@@domain-manager-availabilityUnknown:Could not be checked right now`;
  }
}

/** Reason of a problem at the registrar, for customers and administrators. */
export function domainProblemLabel(code: string | null): string | null {
  switch (code) {
    case null:
    case '':
      return null;
    case 'invalid_contact':
      return $localize`:@@domain-manager-problemContact:The registrar does not accept the details of the contact. Correct the contact and try again.`;
    case 'invalid_auth_code':
      return $localize`:@@domain-manager-problemAuthCode:The transfer code is not correct. Get a new one from the current registrar and try again.`;
    case 'locked':
      return $localize`:@@domain-manager-problemLocked:The domain is locked at the current registrar. Remove the transfer lock there and try again.`;
    case 'unavailable':
      return $localize`:@@domain-manager-problemUnavailable:The domain is no longer available.`;
    case 'not_found':
      return $localize`:@@domain-manager-problemNotFound:The registrar does not have this domain.`;
    case 'credentials_rejected':
      return $localize`:@@domain-manager-problemCredentials:The registrar rejects the credentials of the account.`;
    case 'ip_not_allowed':
      return $localize`:@@domain-manager-problemAddress:The registrar does not accept requests from our addresses. Allow them in the account.`;
    case 'insufficient_balance':
      return $localize`:@@domain-manager-problemBalance:The balance of the registrar account is too low.`;
    case 'delayed':
      return $localize`:@@domain-manager-problemDelayed:This takes longer than usual. We are taking care of it, there is nothing for you to do.`;
    case 'nameservers_required':
      return $localize`:@@domain-manager-problemNameservers:This registrar only takes over domains that already use its nameservers. Enter the nameservers of the DNS zone at the current registrar. The transfer then starts by itself.`;
    case 'not_supported':
      return $localize`:@@domain-manager-problemNotSupported:The registrar does not support this.`;
    default:
      return $localize`:@@domain-manager-problemOther:The registrar refused the request.`;
  }
}
