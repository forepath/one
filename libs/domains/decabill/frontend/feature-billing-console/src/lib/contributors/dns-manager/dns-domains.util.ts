import type { DnsZoneStatus } from '@forepath/decabill/frontend/data-access-billing-console';
import type { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { formatBillingDate } from '../../billing-format';

import type { DnsDomain, DnsDomainReadOnlyReason } from './dns-domains.types';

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
