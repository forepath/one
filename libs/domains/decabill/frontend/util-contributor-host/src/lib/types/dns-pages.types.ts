import type { InputSignal, Type } from '@angular/core';

/** Own DNS account of a customer, as its page shows it. */
export interface DnsAccountSectionAccount {
  id: string;
  status: 'unverified' | 'valid' | 'invalid';
  /** Off: no further domains. */
  isActive: boolean;
}

/** Inputs of a section on the page of an own DNS account. */
export interface DnsAccountSectionInputs {
  account: DnsAccountSectionAccount;
  /** Tells the page that something in the account has changed, so that it loads the account again. */
  changed: () => void;
}

export type DnsAccountSectionComponent = Type<{
  [Name in keyof DnsAccountSectionInputs]: InputSignal<DnsAccountSectionInputs[Name] | null>;
}>;

/** What the tab "Domains" on the page of an own DNS account shows. */
export interface DnsAccountSectionUi {
  /** Loaded when the tab is opened. */
  readonly load: () => Promise<DnsAccountSectionComponent>;
}

/**
 * The page of one DNS zone in the administration. The zone is the route parameter `domainId`. The route data
 * `dnsDomainsAdmin: true` tells a page that customers can open as well where it is.
 */
export interface DnsZonePageUi {
  readonly load: () => Promise<Type<unknown>>;
}
