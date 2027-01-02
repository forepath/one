import { ORDER_PROVIDER_ACCOUNT_KEY } from '@forepath/decabill/frontend/util-contributor-host';

import { DOMAIN_ACTIONS, DOMAIN_CHECK_LIMIT, DOMAIN_CONFIG } from '../constants/domain-manager.constants';
import { DOMAIN_ROLE_LABELS, domainActionLabel } from '../labels/domain-manager.labels';
import type {
  DomainAction,
  DomainAvailability,
  DomainContact,
  DomainContactField,
  DomainTld,
} from '../types/domain-manager.types';
import type { DomainAccountChoice, DomainOrderForm } from '../types/domain-order.types';

import { areNameserversValid, parseNameservers } from './domain-nameservers.utils';

export function createDomainOrder(): DomainOrderForm {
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
    accountId: text(config[ORDER_PROVIDER_ACCOUNT_KEY]),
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
    ...(form.accountId ? { [ORDER_PROVIDER_ACCOUNT_KEY]: form.accountId } : {}),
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
export function listDomainCheckNames(input: string, tlds: readonly DomainTld[]): string[] {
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
export function findDomainTld(name: string, tlds: readonly DomainTld[]): DomainTld | null {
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

export function listMissingContactFields(
  contact: DomainContact | undefined,
  fields: readonly DomainContactField[],
): DomainContactField[] {
  return contact ? fields.filter((field) => field.required && !contact.extra?.[field.key]?.trim()) : [];
}

export function areOrderNameserversValid(form: Pick<DomainOrderForm, 'nameserverMode' | 'nameservers'>): boolean {
  if (form.nameserverMode === 'zone') return true;

  return areNameserversValid(parseNameservers(form.nameservers));
}

/** What can be ordered: existing domains are only connected from an own account. */
export function listDomainOrderActions(tlds: readonly DomainTld[], hasAccount: boolean): DomainAction[] {
  const capabilities = tlds.flatMap(({ registrars }) => registrars.map((entry) => entry.capabilities));

  return DOMAIN_ACTIONS.filter((action) =>
    action === 'connect'
      ? hasAccount
      : capabilities.some((entry) => (action === 'transfer' ? entry.transferIn : entry.register)),
  );
}

/** Rows of the order summary. */
export function listDomainOrderSummary(
  form: DomainOrderForm,
  accounts: readonly DomainAccountChoice[],
  contacts: readonly DomainContact[],
): Array<{ label: string; value: string }> {
  const account = accounts.find(({ id }) => id === form.accountId);
  const owner = contacts.find(({ id }) => id === form.owner);

  return [
    { label: $localize`:@@domain-manager-colDomain:Domain`, value: form.name },
    { label: $localize`:@@domain-manager-orderAction:Order`, value: domainActionLabel(form.action) },
    ...(accounts.length > 0
      ? [
          {
            label: $localize`:@@domain-manager-orderAt:Order at`,
            value: account?.name ?? $localize`:@@domain-manager-orderAtOurs:Our registrar`,
          },
        ]
      : []),
    ...(owner && form.action !== 'connect' ? [{ label: DOMAIN_ROLE_LABELS.owner, value: owner.label }] : []),
    {
      label: $localize`:@@domain-manager-nameservers:Nameservers`,
      value:
        form.nameserverMode === 'external'
          ? parseNameservers(form.nameservers).join(', ')
          : $localize`:@@domain-manager-dnsModeZone:Manage DNS here`,
    },
  ];
}
