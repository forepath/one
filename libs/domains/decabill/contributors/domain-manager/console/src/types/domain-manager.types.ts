export type DomainAction = 'register' | 'transfer' | 'connect';

export type DomainStatus =
  | 'ordered'
  | 'pending'
  | 'active'
  | 'failed'
  | 'expired'
  | 'redemption'
  | 'transferring_out'
  | 'ended';

export type DomainNameserverMode = 'zone' | 'external';
export type DomainZoneState = 'none' | 'pending' | 'kept' | 'ready' | 'blocked';
export type DomainOperationKind = 'register' | 'transfer' | 'renew' | 'owner_change';
export type DomainOperationStatus = 'sending' | 'waiting' | 'succeeded' | 'failed' | 'unclear';
export type DomainAvailability = 'available' | 'taken' | 'premium' | 'invalid' | 'unknown' | 'unsupported';

export interface DomainDsRecord {
  keyTag: number;
  algorithm: number;
  digestType: number;
  digest: string;
  publicKey?: string;
}

/** What the registrar can do for a domain ending. */
export interface RegistrarCapabilities {
  register: boolean;
  transferIn: boolean;
  contacts: boolean;
  nameservers: boolean;
  dnssec: boolean;
  transferLock: boolean;
  privacy: boolean;
  authCode: boolean;
  autoRenewControl: boolean;
  renewal: 'explicit' | 'automatic';
}

export interface RegisteredDomain {
  id: string;
  userId: string;
  /** Administrators only. */
  ownerEmail?: string | null;
  subscriptionId: string;
  subscriptionItemId: string;
  name: string;
  displayName: string;
  tld: string;
  action: DomainAction;
  status: DomainStatus;
  errorCode: string | null;
  registrar: { id: string; name: string };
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
  dnssec: { enabled: boolean; dsRecords: DomainDsRecord[] };
  contacts: { owner: string | null; admin: string | null; tech: string | null; billing: string | null };
  ownerVerificationPending: boolean;
  /** What can be changed right now. */
  capabilities: Omit<RegistrarCapabilities, 'register' | 'transferIn' | 'renewal'> & {
    retry: boolean;
    renew: boolean;
    resendVerification: boolean;
  };
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface RegisteredDomainList {
  items: RegisteredDomain[];
  total: number;
}

export interface DomainListParams {
  search?: string;
  status?: DomainStatus | '';
  limit?: number;
  offset?: number;
}

export interface DomainOperation {
  id: string;
  kind: DomainOperationKind;
  status: DomainOperationStatus;
  errorCode: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export type DomainContactType = 'person' | 'organization';

export interface DomainContactInput {
  label?: string;
  type: DomainContactType;
  organization?: string | null;
  firstName: string;
  lastName: string;
  street: string;
  postalCode: string;
  city: string;
  state?: string | null;
  countryCode: string;
  phone: string;
  email: string;
  extra?: Record<string, string>;
}

export interface DomainContact extends Required<DomainContactInput> {
  id: string;
  userId: string;
  ownerEmail?: string | null;
  /** Domains using it: it cannot be deleted then. */
  domainCount: number;
  createdAt: string;
}

export interface DomainContactField {
  key: string;
  label: string;
  required: boolean;
  options?: ReadonlyArray<{ value: string; label: string }>;
}

export interface DomainTld {
  tld: string;
  registrars: Array<{
    id: string;
    name: string;
    capabilities: RegistrarCapabilities;
    contactFields: readonly DomainContactField[];
  }>;
}

export interface DomainCheck {
  name: string;
  displayName: string;
  availability: DomainAvailability;
  registrar: { id: string; name: string } | null;
}

export interface DomainPlan {
  id: string;
  name: string;
}

export interface DomainContactRoles {
  ownerContactId: string;
  adminContactId?: string | null;
  techContactId?: string | null;
  billingContactId?: string | null;
}

export interface DomainRetryInput {
  authCode?: string;
  ownerContactId?: string;
}

export interface DomainNameserverInput {
  mode: DomainNameserverMode;
  nameservers?: string[];
}

export interface DomainDnssecInput {
  enabled: boolean;
  dsRecords?: DomainDsRecord[];
}

/** Fields of a DS record as they are typed. */
export interface DomainDsForm {
  keyTag: string;
  algorithm: string;
  digestType: string;
  digest: string;
  publicKey: string;
}

/** Settings that are only on or off. */
export type DomainSwitch = 'lock' | 'privacy';
export type DomainContactRole = 'owner' | 'admin' | 'tech' | 'billing';

/** What cannot be undone and is asked for first. */
export type DomainConfirmation = 'renew' | 'zone' | 'dnssecOff';
export type DomainDialog = 'nameservers' | 'contacts' | 'retry' | 'dnssec' | 'authCode' | 'confirm';
