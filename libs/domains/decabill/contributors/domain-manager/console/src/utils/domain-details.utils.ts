import type { FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import { DOMAIN_ROLE_LABELS, domainProblemLabel, domainStatusLabel } from '../labels/domain-manager.labels';
import type { DomainContact, RegisteredDomain } from '../types/domain-manager.types';

import { domainContactName } from './domain-contacts.utils';
import { formatDomainDate, formatDomainDateTime } from './domain-dates.utils';

/** The domain waits for something: read it again now and then. */
export function isDomainInProgress(domain: Pick<RegisteredDomain, 'status' | 'zone'>): boolean {
  return domain.status === 'ordered' || domain.status === 'pending' || domain.zone.state === 'pending';
}

export function usesDomainZone(domain: RegisteredDomain): boolean {
  return domain.nameserverMode === 'zone' && domain.zone.state !== 'kept';
}

/** The zone exists, the domain still uses other nameservers. */
export function canUseDomainZone(domain: RegisteredDomain): boolean {
  return domain.capabilities.nameservers && !usesDomainZone(domain);
}

export function domainZoneLink({ zone }: RegisteredDomain, adminMode: boolean): string[] | null {
  if (!zone.id) return null;

  return adminMode ? ['/administration', 'dns-zones', zone.id] : ['/addons', 'domains', zone.id];
}

export function domainServiceLink(domain: RegisteredDomain, adminMode: boolean): string[] {
  return [
    ...(adminMode ? ['/administration', 'subscriptions'] : ['/subscriptions']),
    domain.subscriptionId,
    'services',
    domain.subscriptionItemId,
  ];
}

/** When it is renewed, or that it is not. */
export function domainRenewalText({ renewsAt, expiresAt }: RegisteredDomain): string {
  if (renewsAt) return formatDomainDate(renewsAt);

  return expiresAt ? $localize`:@@domain-manager-notRenewed:Not renewed` : '-';
}

/** What is wrong, with the nameservers a transfer waits for. */
export function domainProblemText({ errorCode, zone }: RegisteredDomain): string | null {
  const label = domainProblemLabel(errorCode);

  return label && errorCode === 'nameservers_required' && zone.nameservers.length > 0
    ? `${label} (${zone.nameservers.join(', ')})`
    : label;
}

export function listDomainDetails(domain: RegisteredDomain, adminMode: boolean): FpcKeyValueItem[] {
  return [
    {
      key: 'name',
      label: $localize`:@@domain-manager-colDomain:Domain`,
      value: domain.displayName,
      // Special characters: the technical name, as DNS records and certificates use it.
      hint: domain.name !== domain.displayName ? domain.name : null,
    },
    { key: 'status', label: $localize`:@@domain-manager-colStatus:Status`, value: domainStatusLabel(domain.status) },
    {
      key: 'registrar',
      label: $localize`:@@domain-manager-colRegistrar:Registrar`,
      value: domain.registrar.name,
      hint: domain.ownAccount ? $localize`:@@domain-manager-inOwnAccount:In the customer's own account` : null,
    },
    {
      key: 'expires',
      label: $localize`:@@domain-manager-colExpires:Runs until`,
      value: formatDomainDate(domain.expiresAt),
    },
    { key: 'renews', label: $localize`:@@domain-manager-colRenews:Renewal`, value: domainRenewalText(domain) },
    // The tab of a service comes without it: the subscription already names the customer.
    ...(adminMode && domain.ownerEmail
      ? [{ key: 'customer', label: $localize`:@@domain-manager-colCustomer:Customer`, value: domain.ownerEmail }]
      : []),
    {
      key: 'synced',
      label: $localize`:@@domain-manager-lastSynced:Last checked`,
      value: domain.lastSyncedAt ? formatDomainDateTime(domain.lastSyncedAt) : '-',
    },
  ];
}

export function listDomainDnsDetails(domain: RegisteredDomain): FpcKeyValueItem[] {
  return [
    {
      key: 'mode',
      label: $localize`:@@domain-manager-dnsManagedBy:Managed by`,
      value: usesDomainZone(domain)
        ? $localize`:@@domain-manager-dnsOurs:The DNS zone here`
        : $localize`:@@domain-manager-dnsExternal:Other nameservers`,
    },
    {
      key: 'nameservers',
      label: $localize`:@@domain-manager-nameservers:Nameservers`,
      value: domain.nameservers.join(', ') || '-',
      mono: domain.nameservers.length > 0,
    },
  ];
}

export function listDomainContacts(domain: RegisteredDomain, contacts: readonly DomainContact[]): FpcKeyValueItem[] {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const owner = domain.contacts.owner ? byId.get(domain.contacts.owner) : undefined;
  const text = (id: string | null): string => {
    const contact = id ? byId.get(id) : undefined;

    if (contact) return domainContactName(contact);

    return owner ? $localize`:@@domain-manager-sameAsOwner:Same as owner` : '-';
  };

  return [
    { key: 'owner', label: DOMAIN_ROLE_LABELS.owner, value: owner ? domainContactName(owner) : '-' },
    { key: 'admin', label: DOMAIN_ROLE_LABELS.admin, value: text(domain.contacts.admin) },
    { key: 'tech', label: DOMAIN_ROLE_LABELS.tech, value: text(domain.contacts.tech) },
    { key: 'billing', label: DOMAIN_ROLE_LABELS.billing, value: text(domain.contacts.billing) },
  ];
}
