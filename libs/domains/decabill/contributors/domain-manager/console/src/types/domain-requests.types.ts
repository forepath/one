import type { SecondFactorChallenge, SecondFactorMethod } from '@forepath/decabill/frontend/util-contributor-host';

import type {
  DomainCheck,
  DomainContact,
  DomainContactInput,
  DomainContactRoles,
  DomainDnssecInput,
  DomainListParams,
  DomainNameserverInput,
  DomainOperation,
  DomainPlan,
  DomainRetryInput,
  DomainSwitch,
  RegisteredDomain,
  RegisteredDomainList,
} from './domain-manager.types';
import type { DomainCustomerProfile, DomainOrderChoices, DomainOrderPlan } from './domain-order.types';

/** A domain, or the domain that belongs to a subscription. */
export type DomainTarget = { kind: 'domain'; id: string } | { kind: 'subscription'; id: string };

/** What can be loaded, by the name it has in the state. */
export interface DomainValues {
  domains: RegisteredDomainList;
  domain: RegisteredDomain;
  operations: DomainOperation[];
  contacts: DomainContact[];
  /** Contacts of all customers, for offers. */
  customerContacts: DomainContact[];
  plans: DomainPlan[];
  profile: DomainCustomerProfile;
  orderChoices: DomainOrderChoices;
  checks: DomainCheck[];
  /** Domains in an own registrar account that can be connected. */
  connectable: Array<{ name: string }>;
}

export type DomainValueName = keyof DomainValues;

export type DomainRequest =
  | { kind: 'domains'; params: DomainListParams; adminMode: boolean }
  | { kind: 'domain'; target: DomainTarget; adminMode: boolean }
  | { kind: 'operations'; domainId: string; adminMode: boolean }
  | { kind: 'contacts'; adminMode: boolean }
  | { kind: 'customerContacts' }
  | { kind: 'plans' }
  | { kind: 'profile' }
  | { kind: 'orderChoices'; plan: DomainOrderPlan }
  | { kind: 'checks'; planId: string; names: string[]; accountId: string | null }
  | { kind: 'connectable'; accountId: string };

export interface DomainLoadOptions {
  /** The old value is something else and must not stay on the screen. */
  reset?: boolean;
  /** Nobody is told that it loads or that it failed. */
  silent?: boolean;
}

/** Proof that the signed-in person asks for the transfer code. */
export interface DomainStepUp {
  currentPassword?: string;
  code?: string;
  method?: SecondFactorMethod;
  webauthn?: object;
}

/** Changes of one domain that the server answers with the domain. */
export type DomainUpdate =
  | { kind: 'setNameservers'; input: DomainNameserverInput }
  | { kind: 'setSwitch'; setting: DomainSwitch; enabled: boolean }
  | { kind: 'setDnssec'; input: DomainDnssecInput }
  | { kind: 'setContacts'; roles: DomainContactRoles }
  | { kind: 'renew' }
  | { kind: 'refresh' }
  | { kind: 'retry'; input: DomainRetryInput };

interface DomainRef {
  domainId: string;
  adminMode: boolean;
}

/** Everything that people can change, with what the server answers in {@link DomainChangeResults}. */
export type DomainChange =
  | (DomainUpdate & DomainRef)
  | ({ kind: 'resendVerification' } & DomainRef)
  | { kind: 'revealAuthCode'; domainId: string; proof: DomainStepUp }
  /** Without an id a new contact is created. */
  | { kind: 'saveContact'; contactId: string | null; input: DomainContactInput }
  | { kind: 'deleteContact'; contactId: string }
  | { kind: 'sendContact'; contactId: string };

export interface DomainChangeResults extends Record<DomainUpdate['kind'], RegisteredDomain> {
  resendVerification: void;
  revealAuthCode: { authCode: string };
  saveContact: DomainContact;
  deleteContact: void;
  /** Domains whose registrar did not accept the contact. */
  sendContact: string[];
}

export type DomainChangeKind = keyof DomainChangeResults;
/** Changes of one area wait for each other: their buttons are off while one runs. */
export type DomainChangeArea = 'domain' | 'authCode' | 'contacts' | 'contactForm';

/** Why a change was refused, and the second factor if the server asks for one. */
export interface DomainChangeFailure {
  kind: DomainChangeKind;
  message: string;
  challenge: SecondFactorChallenge | null;
}

/** A page, tab or dialog that forgets its values and ends its requests when it closes. */
export type DomainView = 'list' | 'domain' | 'contacts' | 'contactForm' | 'order' | 'orderSearch';
