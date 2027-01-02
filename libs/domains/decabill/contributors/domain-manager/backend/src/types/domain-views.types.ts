import type {
  RegistrarAvailability,
  RegistrarCapabilities,
  RegistrarContactField,
  RegistrarContactType,
  RegistrarDsRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type {
  DomainAction,
  DomainNameserverMode,
  DomainOperationKind,
  DomainOperationStatus,
  DomainStatus,
  DomainZoneState,
} from './domain-manager.types';

export interface DomainContactView {
  id: string;
  userId: string;
  /** Administrators only. */
  ownerEmail?: string | null;
  label: string;
  type: RegistrarContactType;
  organization: string | null;
  firstName: string;
  lastName: string;
  street: string;
  postalCode: string;
  city: string;
  state: string | null;
  countryCode: string;
  phone: string;
  email: string;
  extra: Record<string, string>;
  /** Domains using it: it cannot be deleted then. */
  domainCount: number;
  createdAt: string;
}

export interface DomainView {
  id: string;
  userId: string;
  /** Administrators only. */
  ownerEmail?: string | null;
  subscriptionId: string;
  subscriptionItemId: string;
  name: string;
  /** With special characters instead of punycode. */
  displayName: string;
  tld: string;
  action: DomainAction;
  status: DomainStatus;
  errorCode: string | null;
  registrar: { id: string; name: string };
  /** The domain is in the customer's own registrar account. */
  ownAccount: boolean;
  expiresAt: string | null;
  /** Planned renewal; null: the domain is not renewed. */
  renewsAt: string | null;
  contractEndedAt: string | null;
  suspended: boolean;
  nameserverMode: DomainNameserverMode;
  nameservers: string[];
  zone: { id: string | null; state: DomainZoneState; nameservers: string[] };
  transferLock: boolean | null;
  privacy: boolean | null;
  dnssec: { enabled: boolean; dsRecords: RegistrarDsRecord[] };
  contacts: { owner: string | null; admin: string | null; tech: string | null; billing: string | null };
  ownerVerificationPending: boolean;
  /** What can be changed for this domain right now. */
  capabilities: Omit<RegistrarCapabilities, 'register' | 'transferIn' | 'renewal'> & {
    retry: boolean;
    renew: boolean;
    resendVerification: boolean;
  };
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface DomainOperationView {
  id: string;
  kind: DomainOperationKind;
  status: DomainOperationStatus;
  errorCode: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface DomainListView {
  items: DomainView[];
  total: number;
}

/** Net prices in EUR at the registrar never leave the API; orders are priced with the price preview. */
export interface DomainTldView {
  tld: string;
  registrars: Array<{
    id: string;
    name: string;
    capabilities: RegistrarCapabilities;
    contactFields: readonly RegistrarContactField[];
  }>;
}

export interface DomainCheckView {
  name: string;
  displayName: string;
  /** `unsupported`: the plan does not offer the TLD. */
  availability: RegistrarAvailability | 'unsupported';
  /** Registrar the domain would be ordered at. */
  registrar: { id: string; name: string } | null;
}

export interface DomainPlanView {
  id: string;
  name: string;
}

/** A domain of an own registrar account that can still be connected. */
export interface ConnectableDomainView {
  name: string;
  expiresAt: string | null;
}
