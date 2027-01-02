import type { OrderPlan } from '@forepath/decabill/frontend/util-contributor-host';

import type {
  DomainAction,
  DomainContact,
  DomainContactRole,
  DomainNameserverMode,
  DomainTld,
} from './domain-manager.types';

/** What the domain step of the order wizard holds; empty contacts other than the owner use the owner. */
export interface DomainOrderForm {
  /** Own registrar account; empty: ordered through our registrar. */
  accountId: string;
  action: DomainAction;
  name: string;
  owner: string;
  admin: string;
  tech: string;
  billing: string;
  nameserverMode: DomainNameserverMode;
  nameservers: string;
  /** Own DNS account the zone is created in; empty: our DNS. */
  dnsAccountId: string;
  authCode: string;
  privacy: boolean;
}

/** Own account of the customer at a registrar. */
export interface DomainAccountChoice {
  id: string;
  name: string;
  providerId: string;
}

export interface DomainDnsAccount {
  id: string;
  name: string;
}

export type DomainOrderPlan = OrderPlan;

/** What the domain step offers for a plan. */
export interface DomainOrderChoices {
  contacts: DomainContact[];
  tlds: DomainTld[];
  accounts: DomainAccountChoice[];
  dnsAccounts: DomainDnsAccount[];
}

/** Opens the dialog for a contact, whose result is put into a field of the order. */
export interface DomainContactRequest {
  role: DomainContactRole;
  contact: DomainContact | null;
}

/** Own details of the customer, for a new contact. */
export interface DomainCustomerProfile {
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
}
