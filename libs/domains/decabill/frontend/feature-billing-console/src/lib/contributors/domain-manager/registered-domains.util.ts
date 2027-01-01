import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import type {
  DomainAction,
  DomainAvailability,
  DomainContact,
  DomainContactInput,
  DomainOperationKind,
  DomainOperationStatus,
  DomainStatus,
  RegisteredDomain,
} from './domain-manager.types';

export function domainStatusLabel(status: DomainStatus): string {
  switch (status) {
    case 'ordered':
      return $localize`:@@featureDomains-statusOrdered:Ordered`;
    case 'pending':
      return $localize`:@@featureDomains-statusPending:In progress`;
    case 'active':
      return $localize`:@@featureDomains-statusActive:Active`;
    case 'failed':
      return $localize`:@@featureDomains-statusFailed:Refused`;
    case 'expired':
      return $localize`:@@featureDomains-statusExpired:Expired`;
    case 'redemption':
      return $localize`:@@featureDomains-statusRedemption:Expired (recoverable)`;
    case 'transferring_out':
      return $localize`:@@featureDomains-statusTransferringOut:Moving away`;
    default:
      return $localize`:@@featureDomains-statusEnded:Ended`;
  }
}

export function domainStatusTone(status: DomainStatus): FpcBadgeTone {
  switch (status) {
    case 'active':
      return 'success';
    case 'ordered':
    case 'pending':
      return 'info';
    case 'failed':
    case 'expired':
    case 'redemption':
      return 'danger';
    case 'transferring_out':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function domainActionLabel(action: DomainAction): string {
  switch (action) {
    case 'transfer':
      return $localize`:@@featureDomains-actionTransfer:Transfer a domain to us`;
    case 'connect':
      return $localize`:@@featureDomains-actionConnect:Connect a domain from your account`;
    default:
      return $localize`:@@featureDomains-actionRegister:Register a new domain`;
  }
}

export function domainOperationLabel(kind: DomainOperationKind): string {
  switch (kind) {
    case 'transfer':
      return $localize`:@@featureDomains-operationTransfer:Transfer`;
    case 'renew':
      return $localize`:@@featureDomains-operationRenew:Renewal`;
    case 'owner_change':
      return $localize`:@@featureDomains-operationOwnerChange:Change of owner`;
    default:
      return $localize`:@@featureDomains-operationRegister:Registration`;
  }
}

export function domainOperationStatusLabel(status: DomainOperationStatus): string {
  switch (status) {
    case 'succeeded':
      return $localize`:@@featureDomains-operationSucceeded:Done`;
    case 'failed':
      return $localize`:@@featureDomains-operationFailed:Refused`;
    case 'unclear':
      return $localize`:@@featureDomains-operationUnclear:Being checked`;
    default:
      return $localize`:@@featureDomains-operationWaiting:In progress`;
  }
}

export function domainOperationTone(status: DomainOperationStatus): FpcBadgeTone {
  return status === 'succeeded'
    ? 'success'
    : status === 'failed'
      ? 'danger'
      : status === 'unclear'
        ? 'warning'
        : 'info';
}

export function domainAvailabilityLabel(availability: DomainAvailability): string {
  switch (availability) {
    case 'available':
      return $localize`:@@featureDomains-availabilityAvailable:Available`;
    case 'taken':
      return $localize`:@@featureDomains-availabilityTaken:Already registered`;
    case 'premium':
      return $localize`:@@featureDomains-availabilityPremium:Premium domain (not offered)`;
    case 'unsupported':
      return $localize`:@@featureDomains-availabilityUnsupported:This ending is not offered`;
    case 'invalid':
      return $localize`:@@featureDomains-availabilityInvalid:Not a valid domain`;
    default:
      return $localize`:@@featureDomains-availabilityUnknown:Could not be checked right now`;
  }
}

/** Reason of a problem at the registrar, for customers and administrators. */
export function domainProblemLabel(code: string | null): string | null {
  switch (code) {
    case null:
    case '':
      return null;
    case 'invalid_contact':
      return $localize`:@@featureDomains-problemContact:The registrar does not accept the details of the contact. Correct the contact and try again.`;
    case 'invalid_auth_code':
      return $localize`:@@featureDomains-problemAuthCode:The transfer code is not correct. Get a new one from the current registrar and try again.`;
    case 'locked':
      return $localize`:@@featureDomains-problemLocked:The domain is locked at the current registrar. Remove the transfer lock there and try again.`;
    case 'unavailable':
      return $localize`:@@featureDomains-problemUnavailable:The domain is no longer available.`;
    case 'not_found':
      return $localize`:@@featureDomains-problemNotFound:The registrar does not have this domain.`;
    case 'credentials_rejected':
      return $localize`:@@featureDomains-problemCredentials:The registrar rejects the credentials of the account.`;
    case 'ip_not_allowed':
      return $localize`:@@featureDomains-problemAddress:The registrar does not accept requests from our addresses. Allow them in the account.`;
    case 'insufficient_balance':
      return $localize`:@@featureDomains-problemBalance:The balance of the registrar account is too low.`;
    case 'delayed':
      return $localize`:@@featureDomains-problemDelayed:This takes longer than usual. We are taking care of it, there is nothing for you to do.`;
    case 'nameservers_required':
      return $localize`:@@featureDomains-problemNameservers:This registrar only takes over domains that already use its nameservers. Enter the nameservers of the DNS zone at the current registrar. The transfer then starts by itself.`;
    case 'not_supported':
      return $localize`:@@featureDomains-problemNotSupported:The registrar does not support this.`;
    default:
      return $localize`:@@featureDomains-problemOther:The registrar refused the request.`;
  }
}

/** Yes, no, or unknown while the registrar has not told yet. */
export function domainSwitchLabel(value: boolean | null): string {
  return value === null
    ? $localize`:@@featureDomains-unknown:Unknown`
    : value
      ? $localize`:@@featureDomains-on:On`
      : $localize`:@@featureDomains-off:Off`;
}

export function domainContactName(contact: Pick<DomainContact, 'organization' | 'firstName' | 'lastName'>): string {
  const person = `${contact.firstName} ${contact.lastName}`.trim();

  return contact.organization ? `${contact.organization} (${person})` : person;
}

export function emptyDomainContact(countryCode = 'DE'): DomainContactInput {
  return {
    type: 'person',
    organization: '',
    firstName: '',
    lastName: '',
    street: '',
    postalCode: '',
    city: '',
    state: '',
    countryCode,
    phone: '',
    email: '',
    extra: {},
  };
}

/** `+49 (30) 123-456` to the international format registries ask for. */
export function normalizeDomainPhone(value: string): string {
  const compact = value.replace(/[\s()/.-]/g, '');

  return compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
}

export function isDomainPhone(value: string): boolean {
  return /^\+[1-9]\d{5,14}$/.test(normalizeDomainPhone(value));
}

export function domainContactValid(contact: DomainContactInput): boolean {
  const filled = [contact.firstName, contact.lastName, contact.street, contact.postalCode, contact.city];

  return (
    filled.every((value) => !!value?.trim()) &&
    /^[A-Za-z]{2}$/.test(contact.countryCode) &&
    isDomainPhone(contact.phone) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim()) &&
    (contact.type === 'person' || !!contact.organization?.trim())
  );
}

/** Nameservers typed one per line (or separated by commas). */
export function parseNameservers(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((value) => value.trim().toLowerCase().replace(/\.$/, ''))
        .filter(Boolean),
    ),
  ];
}

export function isNameserver(value: string): boolean {
  return value.length <= 253 && /^(?=.*\.)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(value);
}

/** The domain waits for something: read it again now and then. */
export function isDomainInProgress(domain: Pick<RegisteredDomain, 'status' | 'zone'>): boolean {
  return domain.status === 'ordered' || domain.status === 'pending' || domain.zone.state === 'pending';
}
