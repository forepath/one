import type { FpcBadgeTone, FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';
import type { NotifyApi } from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_MANAGER_TAB_ID } from '../constants/dns-manager.constants';
import type { DnsAdminZone, DnsDomain, DnsDomainDetail, DnsDomainReadOnlyReason } from '../types/dns-domains.types';
import type { DnsDomainFacts } from '../types/dns-domains.types';
import type { DnsGrant } from '../types/dns-manager.types';
import type { DnsZoneStatus } from '../types/dns-zones.types';

import { formatDnsDate, formatDnsDateTime } from './dns-dates.utils';

export function dnsDomainTypeLabel(type: DnsDomain['type']): string {
  return type === 'own'
    ? $localize`:@@dns-manager-kindOwnDomain:Own domain`
    : $localize`:@@dns-manager-kindSubdomain:Subdomain`;
}

export function dnsSubdomainOfLabel(parentZone: string): string {
  return $localize`:@@dns-manager-subdomainOf:Subdomain of ${parentZone}:zone:`;
}

export function dnsDomainStatusLabel(status: DnsZoneStatus): string {
  switch (status) {
    case 'active':
      return $localize`:@@dns-manager-zone-statusActive:Active`;
    case 'pending':
      return $localize`:@@dns-manager-zone-statusPending:Pending delegation`;
    default:
      return $localize`:@@dns-manager-zone-statusError:Error`;
  }
}

export function dnsDomainStatusTone(status: DnsZoneStatus): FpcBadgeTone {
  return status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'danger';
}

/** Where the domain is hosted: the operator's DNS or the customer's own account. */
export function dnsDomainHostingLabel(domain: Pick<DnsDomain, 'dnsAccount'>): string {
  return domain.dnsAccount?.name ?? $localize`:@@dns-manager-hostingOperator:Our DNS`;
}

/** Facts above the tabs of a domain; staff also see where the zone is kept and what it is used for. */
export function dnsDomainDetailItems(domain: DnsDomainDetail | DnsAdminZone): FpcKeyValueItem[] {
  const zone = 'kind' in domain ? domain : null;

  return factItems({
    nameservers: domain.nameservers,
    provider: zone?.providerName,
    hosting: !zone || domain.dnsAccount ? dnsDomainHostingLabel(domain) : undefined,
    parentZone: domain.parentZone,
    uses: [
      ...(zone?.isServiceHostnameZone ? [$localize`:@@dns-manager-useServiceHostnames:Service hostnames`] : []),
      ...(zone?.allowCustomerSubdomains ? [$localize`:@@dns-manager-useSubdomains:Customer subdomains`] : []),
    ],
    recordQuota: domain.recordQuota,
    delegation: domain.type === 'own' ? { lastCheckedAt: domain.lastVerifiedAt } : undefined,
    createdAt: domain.createdAt,
    createdByTeam: domain.createdBy === 'admin' && !zone,
    description: zone?.description,
  });
}

/** The same facts in the DNS tab of a service, for the selected domain or subdomain. */
export function dnsGrantDetailItems(grant: DnsGrant, recordQuota: number, adminMode: boolean): FpcKeyValueItem[] {
  const { zone } = grant;
  const whole = grant.scope === 'zone';

  return factItems({
    nameservers: whole ? zone.nameservers : [],
    provider: adminMode ? zone.providerName : undefined,
    hosting: zone.inCustomerAccount
      ? $localize`:@@dns-manager-hostingOwnAccount:Own DNS account`
      : adminMode
        ? undefined
        : dnsDomainHostingLabel({ dnsAccount: null }),
    parentZone: whole ? null : zone.name,
    recordQuota,
    delegation: whole ? { lastCheckedAt: zone.lastVerifiedAt } : undefined,
    createdAt: grant.createdAt,
    // Own domains are the customer's, also when the order of the domain assigned them.
    createdByTeam: grant.origin === 'admin' && !whole && !adminMode,
  });
}

function factItems(facts: DnsDomainFacts): FpcKeyValueItem[] {
  const items: (FpcKeyValueItem | false)[] = [
    facts.nameservers.length > 0 && {
      key: 'nameservers',
      label: $localize`:@@dns-manager-detailNameservers:Nameservers`,
      value: facts.nameservers.join(', '),
      mono: true,
    },
    !!facts.provider && {
      key: 'provider',
      label: $localize`:@@dns-manager-detailProvider:DNS provider`,
      value: facts.provider,
    },
    !!facts.hosting && {
      key: 'hosting',
      label: $localize`:@@dns-manager-detailHosting:Kept in`,
      value: facts.hosting,
    },
    !!facts.parentZone && {
      key: 'parentZone',
      label: $localize`:@@dns-manager-detailParentZone:Part of`,
      value: facts.parentZone,
      mono: true,
    },
    !!facts.uses?.length && {
      key: 'uses',
      label: $localize`:@@dns-manager-detailUses:Used for`,
      value: facts.uses.join(', '),
    },
    facts.recordQuota > 0 && {
      key: 'recordQuota',
      label: $localize`:@@dns-manager-detailRecordQuota:Record limit`,
      value: facts.recordQuota,
    },
    !!facts.delegation && {
      key: 'lastVerified',
      label: $localize`:@@dns-manager-detailLastChecked:Delegation last checked`,
      value: formatDnsDateTime(facts.delegation.lastCheckedAt),
    },
    {
      key: 'created',
      label: $localize`:@@dns-manager-colAdded:Added`,
      value: formatDnsDate(facts.createdAt),
      hint: facts.createdByTeam ? $localize`:@@dns-manager-addedByTeam:By our team` : undefined,
    },
    !!facts.description && {
      key: 'description',
      label: $localize`:@@dns-manager-detailDescription:Description`,
      value: facts.description,
    },
  ];

  return items.filter((item): item is FpcKeyValueItem => item !== false);
}

export function dnsNameserversMessage(nameservers: readonly string[]): string {
  const joined = nameservers.join(', ');

  return $localize`:@@dns-manager-nameservers:Set these nameservers at your registrar: ${joined}:nameservers:`;
}

export function dnsDomainRemovalMessage(removalAt: string): string {
  const date = formatDnsDate(removalAt);

  return $localize`:@@dns-manager-removalAt:Unused domains that are not delegated are removed automatically, this one on ${date}:date:.`;
}

export function dnsDomainReadOnlyMessage(reason: DnsDomainReadOnlyReason): string | null {
  switch (reason) {
    case 'access':
      return $localize`:@@dns-manager-readOnlyAccess:You can view the records of this domain but not change them.`;
    case 'suspended':
      return $localize`:@@dns-manager-readOnlySuspended:A service using this domain is suspended. Its records cannot be changed until the service runs again.`;
    case 'unavailable':
      return $localize`:@@dns-manager-readOnlyUnavailable:The service of this domain is not available at the moment. Its records cannot be changed.`;
    case 'account':
      return $localize`:@@dns-manager-readOnlyAccount:The provider rejects the credentials of the DNS account this domain is in. Update them under Cloud accounts to change records again.`;
    default:
      return null;
  }
}

export function dnsDomainRemoveLabel(domain: Pick<DnsDomain, 'dnsAccount'>): string {
  return domain.dnsAccount
    ? $localize`:@@dns-manager-disconnectDomain:Disconnect domain`
    : $localize`:@@dns-manager-deleteDomain:Delete domain`;
}

/** Zones in own DNS accounts are only disconnected; zones at the operator's DNS are deleted there. */
export function dnsDomainRemoveMessage(domain: Pick<DnsDomain, 'dnsAccount' | 'name'>): string {
  return domain.dnsAccount
    ? $localize`:@@dns-manager-disconnectDomainMessage:Disconnect ${domain.name}:domain:? The domain and its records stay in your DNS account.`
    : $localize`:@@dns-manager-deleteDomainMessage:Delete ${domain.name}:domain:? The domain and all its records are deleted at our DNS provider.`;
}

/** Toast of a delegation check. */
export function notifyDnsDomainVerified(notify: NotifyApi, { status }: Pick<DnsDomain, 'status'>): void {
  const label = dnsDomainStatusLabel(status);
  const message = $localize`:@@dns-manager-domainVerified:Domain checked: ${label}:status:.`;

  if (status === 'active') notify.success(message);
  else if (status === 'pending') notify.warning(message);
  else notify.error(message);
}

/** The DNS tab of the service that uses a domain. */
export const dnsServiceLink = (service: { subscriptionId: string; itemId: string }, adminMode: boolean): string[] => [
  adminMode ? '/administration/subscriptions' : '/subscriptions',
  service.subscriptionId,
  'services',
  service.itemId,
  DNS_MANAGER_TAB_ID,
];

export const isDnsAdminZone = (domain: DnsDomainDetail | null): domain is DnsAdminZone => !!domain && 'kind' in domain;
