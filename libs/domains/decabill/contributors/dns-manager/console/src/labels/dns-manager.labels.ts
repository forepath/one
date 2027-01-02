import type { FpcMenuItem } from '@forepath/shared/frontend/ui-components';
import { fpcCopyIdMenuItem } from '@forepath/shared/frontend/ui-components';

import type { DnsDomainTab } from '../types/dns-domains.types';
import type { DnsGrant, DnsZoneOffer } from '../types/dns-manager.types';
import type { DnsAddKind } from '../types/dns-own-domains.types';
import type { DnsGrantAccess } from '../types/dns-zones.types';

export const DNS_OPEN_LABEL = $localize`:@@dns-manager-list-open:Open`;
export const DNS_EDIT_LABEL = $localize`:@@dns-manager-list-edit:Edit`;
export const DNS_DELETE_LABEL = $localize`:@@dns-manager-list-delete:Delete`;

export const DNS_ACCESS_LABELS: Readonly<Record<DnsGrantAccess, string>> = {
  write: $localize`:@@dns-manager-write:Writable`,
  read: $localize`:@@dns-manager-read:Read-only`,
};

export const DNS_GRANT_KIND_LABELS: Readonly<Record<DnsGrant['scope'], string>> = {
  subdomain: $localize`:@@dns-manager-kindSubdomain:Subdomain`,
  zone: $localize`:@@dns-manager-kindOwnDomain:Own domain`,
};

export const DNS_ADD_KIND_LABELS: Readonly<Record<DnsAddKind, string>> = {
  subdomain: $localize`:@@dns-manager-subdomain:Subdomain`,
  own: $localize`:@@dns-manager-ownDomainKind:Own domain`,
  grant: $localize`:@@dns-manager-grant:Grant zone`,
};

export const DNS_LABEL_MODE_LABELS: Readonly<Record<DnsZoneOffer['labelMode'], string>> = {
  generated: $localize`:@@dns-manager-modeGenerated:A subdomain is generated`,
  custom: $localize`:@@dns-manager-modeCustom:Choose your subdomain`,
  custom_or_generated: $localize`:@@dns-manager-modeEither:Choose a subdomain or generate one`,
};

export const DNS_DOMAIN_TAB_LABELS: Readonly<Record<DnsDomainTab, string>> = {
  records: $localize`:@@dns-manager-tabRecords:Records`,
  services: $localize`:@@dns-manager-colServices:Services`,
  subdomains: $localize`:@@dns-manager-tabSubdomains:Subdomains`,
};

/** Ids are never shown, only copied. */
export const copyDnsIdItem = (): FpcMenuItem => fpcCopyIdMenuItem($localize`:@@dns-manager-list-copyId:Copy ID`);

export const dnsDomainAddedLabel = (isActive: boolean): string =>
  isActive
    ? $localize`:@@dns-manager-domainConnected:Domain added.`
    : $localize`:@@dns-manager-domainAdded:Domain added. Delegate it to the nameservers shown to activate it.`;
