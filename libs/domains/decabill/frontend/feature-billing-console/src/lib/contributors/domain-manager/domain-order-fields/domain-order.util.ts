import { CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY } from '@forepath/decabill/frontend/data-access-billing-console';

import { DOMAIN_CONFIG } from '../domain-manager.constants';
import type {
  DomainAction,
  DomainAvailability,
  DomainContact,
  DomainContactField,
  DomainNameserverMode,
  DomainTld,
} from '../domain-manager.types';
import { isNameserver, parseNameservers } from '../registered-domains.util';

export const DOMAIN_CHECK_LIMIT = 10;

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

export function emptyDomainOrder(): DomainOrderForm {
  return {
    accountId: '',
    action: 'register',
    name: '',
    owner: '',
    admin: '',
    tech: '',
    billing: '',
    nameserverMode: 'zone',
    nameservers: '',
    dnsAccountId: '',
    authCode: '',
    privacy: true,
  };
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The form for a stored cart line (secrets keep their placeholder: sent back, the stored value stays). */
export function domainOrderFromConfig(config: Record<string, unknown>): DomainOrderForm {
  const nameservers = config[DOMAIN_CONFIG.nameservers];
  const names = Array.isArray(nameservers) ? nameservers.filter((name) => typeof name === 'string') : [];
  const action = config[DOMAIN_CONFIG.action];

  return {
    accountId: text(config[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY]),
    action: action === 'transfer' || action === 'connect' ? action : 'register',
    name: text(config[DOMAIN_CONFIG.domain]),
    owner: text(config[DOMAIN_CONFIG.ownerContactId]),
    admin: text(config[DOMAIN_CONFIG.adminContactId]),
    tech: text(config[DOMAIN_CONFIG.techContactId]),
    billing: text(config[DOMAIN_CONFIG.billingContactId]),
    nameserverMode: names.length > 0 ? 'external' : 'zone',
    nameservers: names.join('\n'),
    dnsAccountId: text(config[DOMAIN_CONFIG.dnsAccountId]),
    authCode: text(config[DOMAIN_CONFIG.authCode]),
    privacy: config[DOMAIN_CONFIG.privacy] !== false,
  };
}

export function domainOrderConfig(form: DomainOrderForm, privacyOffered: boolean): Record<string, unknown> {
  const external = form.nameserverMode === 'external';

  return {
    [DOMAIN_CONFIG.domain]: form.name.trim().toLowerCase(),
    [DOMAIN_CONFIG.action]: form.action,
    ...(form.accountId ? { [CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY]: form.accountId } : {}),
    ...(form.owner ? { [DOMAIN_CONFIG.ownerContactId]: form.owner } : {}),
    ...(form.admin ? { [DOMAIN_CONFIG.adminContactId]: form.admin } : {}),
    ...(form.tech ? { [DOMAIN_CONFIG.techContactId]: form.tech } : {}),
    ...(form.billing ? { [DOMAIN_CONFIG.billingContactId]: form.billing } : {}),
    ...(external ? { [DOMAIN_CONFIG.nameservers]: parseNameservers(form.nameservers) } : {}),
    ...(!external && form.dnsAccountId ? { [DOMAIN_CONFIG.dnsAccountId]: form.dnsAccountId } : {}),
    ...(form.action === 'transfer' && form.authCode.trim() ? { [DOMAIN_CONFIG.authCode]: form.authCode.trim() } : {}),
    ...(form.action !== 'connect' && privacyOffered ? { [DOMAIN_CONFIG.privacy]: form.privacy } : {}),
  };
}

/** Names to look up: the domain as typed, or without an ending the first endings of the plan. */
export function domainCheckNames(input: string, tlds: readonly DomainTld[]): string[] {
  const name = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '');

  if (!name) return [];

  return name.includes('.') ? [name] : tlds.slice(0, DOMAIN_CHECK_LIMIT).map(({ tld }) => `${name}.${tld}`);
}

/** The longest ending of the plan the name has (`co.uk` before `uk`). */
export function domainTldOf(name: string, tlds: readonly DomainTld[]): DomainTld | null {
  return (
    [...tlds].sort((a, b) => b.tld.length - a.tld.length).find(({ tld }) => name.toLowerCase().endsWith(`.${tld}`)) ??
    null
  );
}

/** Transfers need a registered domain; a registry that cannot tell does not stop them. */
export function isDomainOrderable(action: DomainAction, availability: DomainAvailability): boolean {
  if (action === 'register') return availability === 'available';

  return action === 'connect' || availability === 'taken' || availability === 'unknown' || availability === 'premium';
}

export function missingContactFields(
  contact: DomainContact | undefined,
  fields: readonly DomainContactField[],
): DomainContactField[] {
  return contact ? fields.filter((field) => field.required && !contact.extra?.[field.key]?.trim()) : [];
}

export function domainOrderNameserversValid(form: Pick<DomainOrderForm, 'nameserverMode' | 'nameservers'>): boolean {
  if (form.nameserverMode === 'zone') return true;

  const names = parseNameservers(form.nameservers);

  return names.length >= 2 && names.length <= 8 && names.every(isNameserver);
}
