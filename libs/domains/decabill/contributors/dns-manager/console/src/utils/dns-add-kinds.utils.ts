import type { DnsManagerOverview, DnsZoneOffer } from '../types/dns-manager.types';
import type { DnsAddKind } from '../types/dns-own-domains.types';

type Overview = DnsManagerOverview | null;

/** Zones in which the customer can still add a subdomain. */
export const claimableDnsOffers = (overview: Overview): DnsZoneOffer[] =>
  (overview?.offers ?? []).filter((offer) => offer.canClaim);

/** New domains at the operator's DNS: add-on option, unless the plan requires own DNS accounts. */
export const areOperatorDomainsAllowed = (overview: Overview, adminMode: boolean): boolean =>
  (adminMode || overview?.limits.allowCustomerZones === true) && overview?.dnsAccountMode !== 'required';

/** Domains in own DNS accounts: the customer's choice (accounts and their zones are never shown to admins). */
export const areAccountDomainsAllowed = (overview: Overview, adminMode: boolean): boolean =>
  !adminMode && (overview?.dnsAccountMode ?? 'prohibited') !== 'prohibited';

export const canAddOwnDomain = (overview: Overview, adminMode: boolean): boolean =>
  areOperatorDomainsAllowed(overview, adminMode) ||
  areAccountDomainsAllowed(overview, adminMode) ||
  (overview?.availableDomains?.length ?? 0) > 0;

/**
 * Kinds the "+" button offers, in modal order: subdomains of offered zones (customers only; admins grant instead),
 * own domains, admin grants of any zone. Empty: no button.
 */
export function dnsAddKinds(overview: Overview, adminMode: boolean): DnsAddKind[] {
  const kinds: DnsAddKind[] = [];

  if (claimableDnsOffers(overview).length > 0 && !adminMode) kinds.push('subdomain');

  if (canAddOwnDomain(overview, adminMode)) kinds.push('own');

  if (adminMode) kinds.push('grant');

  return kinds;
}
