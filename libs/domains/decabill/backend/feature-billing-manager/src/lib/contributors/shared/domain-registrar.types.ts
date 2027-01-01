import type { ProvisioningCredentials } from '../../utils/provider-env-defaults.utils';

/** What a registrar can do for one TLD. The console, the API and MCP offer only what is true here. */
export interface RegistrarCapabilities {
  register: boolean;
  transferIn: boolean;
  /** Owner and other contacts can be changed. */
  contacts: boolean;
  nameservers: boolean;
  dnssec: boolean;
  transferLock: boolean;
  privacy: boolean;
  authCode: boolean;
  /** The renewal at the registrar can be switched off, so a cancelled domain expires. */
  autoRenewControl: boolean;
  /**
   * `explicit`: every renewal is ordered. `automatic`: the registrar renews by itself until that is switched off, so a
   * renewal is never ordered, only confirmed by the new expiry date.
   */
  renewal: 'explicit' | 'automatic';
}

export type RegistrarContactType = 'person' | 'organization';

/** Contact data as sent to a registrar. Never log it. */
export interface RegistrarContact {
  type: RegistrarContactType;
  organization?: string | null;
  firstName: string;
  lastName: string;
  street: string;
  postalCode: string;
  city: string;
  state?: string | null;
  /** ISO 3166-1 alpha-2. */
  countryCode: string;
  /** E.164, for example `+4930123456`. */
  phone: string;
  email: string;
  /** Extra fields a TLD asks for (see `RegistrarTld.contactFields`). */
  extra?: Readonly<Record<string, string>>;
}

export type RegistrarContactRole = 'owner' | 'admin' | 'tech' | 'billing';
export type RegistrarContacts = Partial<Record<RegistrarContactRole, RegistrarContact>> & { owner: RegistrarContact };

export interface RegistrarContactField {
  key: string;
  label: string;
  required: boolean;
  options?: readonly { value: string; label: string }[];
}

/** Net prices for one year in the registrar's currency; null when it does not offer or publish one. */
export interface RegistrarPrices {
  currency: string;
  register: number | null;
  renew: number | null;
  transfer: number | null;
}

export interface RegistrarTld {
  /** Without a leading dot, lower case, punycode (`de`, `co.uk`). */
  tld: string;
  prices: RegistrarPrices;
  capabilities: RegistrarCapabilities;
  contactFields: readonly RegistrarContactField[];
}

/** `premium` names are never sold: their price differs from the price list. */
export type RegistrarAvailability = 'available' | 'taken' | 'premium' | 'invalid' | 'unknown';

export type RegistrarDomainStatus =
  | 'active'
  | 'pending_registration'
  | 'pending_transfer_in'
  | 'pending_transfer_out'
  | 'expired'
  | 'redemption'
  | 'transferred_away'
  | 'failed';

export interface RegistrarDsRecord {
  keyTag: number;
  algorithm: number;
  digestType: number;
  digest: string;
  /** The key itself (base64, DNSKEY flags 257): some registries (.de) publish it instead of the digest. */
  publicKey?: string;
}

/** A domain as the registrar reports it; undefined fields are not reported by it. */
export interface RegistrarDomain {
  name: string;
  status: RegistrarDomainStatus;
  expiresAt?: Date | null;
  nameservers?: string[];
  autoRenew?: boolean;
  /** How this domain is renewed, when the account decides and not the registrar; see `RegistrarCapabilities`. */
  renewal?: 'explicit' | 'automatic';
  locked?: boolean;
  privacy?: boolean;
  dsRecords?: RegistrarDsRecord[];
  /** The owner has to confirm the email address, otherwise the registry may suspend the domain. */
  ownerVerificationPending?: boolean;
}

export interface RegisterDomainInput {
  name: string;
  years: 1;
  contacts: RegistrarContacts;
  nameservers?: string[];
  privacy?: boolean;
}

export interface TransferDomainInput {
  name: string;
  /** Used for this call only; never stored or logged. */
  authCode?: string;
  contacts: RegistrarContacts;
}

/**
 * Failure of a registrar call. `outcome` decides what may happen next:
 *
 * - `refused`: the registrar said no, nothing was ordered or changed.
 * - `not_sent`: the request never reached the registrar and may be repeated.
 * - `unknown`: it may have been executed (timeout, broken answer). Never repeat it before the domain was looked up.
 */
export class RegistrarError extends Error {
  constructor(
    message: string,
    readonly outcome: 'refused' | 'not_sent' | 'unknown',
    /** Stable reason for messages and to-dos; never the registrar's raw text. */
    readonly code:
      | 'credentials_rejected'
      | 'ip_not_allowed'
      | 'insufficient_balance'
      | 'unavailable'
      | 'invalid_contact'
      | 'invalid_auth_code'
      | 'locked'
      | 'already_renewed'
      | 'not_found'
      | 'not_supported'
      | 'rate_limited'
      | 'unreachable'
      | 'rejected',
  ) {
    super(message);
    this.name = 'RegistrarError';
  }
}

/**
 * Domain side of a provider with `serviceKind: 'domain'`: a plain API client without billing or customer logic. All
 * names are lower case punycode. Optional methods match the capabilities of the TLD.
 */
export interface DomainRegistrarApi {
  /** TLDs with prices and capabilities; `tlds` limits registrars that only answer per TLD. */
  listTlds(credentials: ProvisioningCredentials, tlds?: readonly string[]): Promise<RegistrarTld[]>;
  checkAvailability(name: string, credentials: ProvisioningCredentials): Promise<RegistrarAvailability>;
  /** Null when the domain is not in the account. */
  getDomain(name: string, credentials: ProvisioningCredentials): Promise<RegistrarDomain | null>;
  /** Domains of the account (customers connect existing ones). */
  listDomains(credentials: ProvisioningCredentials): Promise<RegistrarDomain[]>;
  register?(input: RegisterDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain>;
  transferIn?(input: TransferDomainInput, credentials: ProvisioningCredentials): Promise<RegistrarDomain>;
  /** `currentExpiry` protects against renewing twice: registrars refuse when it does not match. */
  renew?(name: string, currentExpiry: Date, credentials: ProvisioningCredentials): Promise<RegistrarDomain>;
  setAutoRenew?(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void>;
  setNameservers?(name: string, nameservers: string[], credentials: ProvisioningCredentials): Promise<void>;
  setContacts?(name: string, contacts: RegistrarContacts, credentials: ProvisioningCredentials): Promise<void>;
  setLock?(name: string, locked: boolean, credentials: ProvisioningCredentials): Promise<void>;
  setPrivacy?(name: string, enabled: boolean, credentials: ProvisioningCredentials): Promise<void>;
  /** Replaces all DS records; an empty list switches DNSSEC off. */
  setDsRecords?(name: string, records: RegistrarDsRecord[], credentials: ProvisioningCredentials): Promise<void>;
  /** Shown once to the customer; never stored or logged. */
  getAuthCode?(name: string, credentials: ProvisioningCredentials): Promise<string>;
  resendOwnerVerification?(name: string, credentials: ProvisioningCredentials): Promise<void>;
  /** Remaining credit, when the registrar works with prepaid balance. */
  getBalance?(credentials: ProvisioningCredentials): Promise<{ amount: number; currency: string } | null>;
}
