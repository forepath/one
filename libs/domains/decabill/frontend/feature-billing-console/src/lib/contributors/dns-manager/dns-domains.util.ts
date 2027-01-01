import type { DnsZoneStatus } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import type { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import type { FpcBadgeTone, FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import type { DnsAdminZone, DnsDomain, DnsDomainDetail, DnsDomainReadOnlyReason } from './dns-domains.types';
import type { DnsGrant } from './dns-manager.types';

export function dnsDomainTypeLabel(type: DnsDomain['type']): string {
  return type === 'own'
    ? $localize`:@@featureDnsManager-kindOwnDomain:Own domain`
    : $localize`:@@featureDnsManager-kindSubdomain:Subdomain`;
}

export function dnsSubdomainOfLabel(parentZone: string): string {
  return $localize`:@@featureDnsManager-subdomainOf:Subdomain of ${parentZone}:zone:`;
}

export function dnsDomainStatusLabel(status: DnsZoneStatus): string {
  switch (status) {
    case 'active':
      return $localize`:@@featureDnsZones-statusActive:Active`;
    case 'pending':
      return $localize`:@@featureDnsZones-statusPending:Pending delegation`;
    default:
      return $localize`:@@featureDnsZones-statusError:Error`;
  }
}

export function dnsDomainStatusTone(status: DnsZoneStatus): FpcBadgeTone {
  return status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'danger';
}

/** Where the domain is hosted: the operator's DNS or the customer's own account. */
export function dnsDomainHostingLabel(domain: Pick<DnsDomain, 'dnsAccount'>): string {
  return domain.dnsAccount?.name ?? $localize`:@@featureDnsManager-hostingOperator:Our DNS`;
}

interface DnsDomainFacts {
  nameservers: readonly string[];
  /** Staff only. */
  provider?: string;
  hosting?: string;
  parentZone?: string | null;
  uses?: readonly string[];
  /** 0: no limit. */
  recordQuota: number;
  /** Only domains that are delegated themselves. */
  delegation?: { lastCheckedAt: string | null };
  createdAt: string;
  createdByTeam?: boolean;
  description?: string | null;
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
      ...(zone?.isServiceHostnameZone ? [$localize`:@@featureDnsManager-useServiceHostnames:Service hostnames`] : []),
      ...(zone?.allowCustomerSubdomains ? [$localize`:@@featureDnsManager-useSubdomains:Customer subdomains`] : []),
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
      ? $localize`:@@featureDnsManager-hostingOwnAccount:Own DNS account`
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
      label: $localize`:@@featureDnsManager-detailNameservers:Nameservers`,
      value: facts.nameservers.join(', '),
      mono: true,
    },
    !!facts.provider && {
      key: 'provider',
      label: $localize`:@@featureDnsManager-detailProvider:DNS provider`,
      value: facts.provider,
    },
    !!facts.hosting && {
      key: 'hosting',
      label: $localize`:@@featureDnsManager-detailHosting:Kept in`,
      value: facts.hosting,
    },
    !!facts.parentZone && {
      key: 'parentZone',
      label: $localize`:@@featureDnsManager-detailParentZone:Part of`,
      value: facts.parentZone,
      mono: true,
    },
    !!facts.uses?.length && {
      key: 'uses',
      label: $localize`:@@featureDnsManager-detailUses:Used for`,
      value: facts.uses.join(', '),
    },
    facts.recordQuota > 0 && {
      key: 'recordQuota',
      label: $localize`:@@featureDnsManager-detailRecordQuota:Record limit`,
      value: facts.recordQuota,
    },
    !!facts.delegation && {
      key: 'lastVerified',
      label: $localize`:@@featureDnsManager-detailLastChecked:Delegation last checked`,
      value: formatBillingDateTime(facts.delegation.lastCheckedAt),
    },
    {
      key: 'created',
      label: $localize`:@@featureDnsManager-colAdded:Added`,
      value: formatBillingDate(facts.createdAt),
      hint: facts.createdByTeam ? $localize`:@@featureDnsManager-addedByTeam:By our team` : undefined,
    },
    !!facts.description && {
      key: 'description',
      label: $localize`:@@featureDnsManager-detailDescription:Description`,
      value: facts.description,
    },
  ];

  return items.filter((item): item is FpcKeyValueItem => item !== false);
}

export function dnsNameserversMessage(nameservers: readonly string[]): string {
  const joined = nameservers.join(', ');

  return $localize`:@@featureDnsManager-nameservers:Set these nameservers at your registrar: ${joined}:nameservers:`;
}

export function dnsDomainRemovalMessage(removalAt: string): string {
  const date = formatBillingDate(removalAt);

  return $localize`:@@featureDnsManager-removalAt:Unused domains that are not delegated are removed automatically, this one on ${date}:date:.`;
}

export function dnsDomainReadOnlyMessage(reason: DnsDomainReadOnlyReason): string | null {
  switch (reason) {
    case 'access':
      return $localize`:@@featureDnsManager-readOnlyAccess:You can view the records of this domain but not change them.`;
    case 'suspended':
      return $localize`:@@featureDnsManager-readOnlySuspended:A service using this domain is suspended. Its records cannot be changed until the service runs again.`;
    case 'unavailable':
      return $localize`:@@featureDnsManager-readOnlyUnavailable:The service of this domain is not available at the moment. Its records cannot be changed.`;
    case 'account':
      return $localize`:@@featureDnsManager-readOnlyAccount:The provider rejects the credentials of the DNS account this domain is in. Update them under Cloud accounts to change records again.`;
    default:
      return null;
  }
}

export function dnsDomainRemoveLabel(domain: Pick<DnsDomain, 'dnsAccount'>): string {
  return domain.dnsAccount
    ? $localize`:@@featureDnsManager-disconnectDomain:Disconnect domain`
    : $localize`:@@featureDnsManager-deleteDomain:Delete domain`;
}

/** Zones in own DNS accounts are only disconnected; zones at the operator's DNS are deleted there. */
export function dnsDomainRemoveMessage(domain: Pick<DnsDomain, 'dnsAccount' | 'name'>): string {
  return domain.dnsAccount
    ? $localize`:@@featureDnsManager-disconnectDomainMessage:Disconnect ${domain.name}:domain:? The domain and its records stay in your DNS account.`
    : $localize`:@@featureDnsManager-deleteDomainMessage:Delete ${domain.name}:domain:? The domain and all its records are deleted at our DNS provider.`;
}

/** Toast of a delegation check. */
export function notifyDnsDomainVerified(notify: NotifyService, domain: Pick<DnsDomain, 'status'>): void {
  const status = dnsDomainStatusLabel(domain.status);

  notify.result({
    tone: dnsDomainStatusTone(domain.status) as 'success' | 'warning' | 'danger',
    message: $localize`:@@featureDnsManager-domainVerified:Domain checked: ${status}:status:.`,
  });
}
