import {
  CustomerCloudAccountStatus,
  type DnsZoneGrantRecord,
  type DnsZoneRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import { DNS_DOMAIN_EXPIRY_NOTICE_DAYS } from '../constants/dns-manager.constants';
import type {
  DnsAccountSummaries,
  DnsCustomerState,
  DnsDomainAccountView,
  DnsDomainReadOnlyReason,
  DnsDomainServiceView,
  DnsDomainView,
  DnsServicesBySubscription,
} from '../types/dns-domains.types';

const DAY_MS = 24 * 60 * 60_000;

/** The full time since a domain was added, and never less than the notice period after the announcement. */
export const removalDate = (createdAt: Date, announcedAt: Date | number, days: number): Date =>
  new Date(
    Math.max(
      new Date(createdAt).getTime() + days * DAY_MS,
      new Date(announcedAt).getTime() + DNS_DOMAIN_EXPIRY_NOTICE_DAYS * DAY_MS,
    ),
  );

/** Same rule as the background check: added by the customer, never delegated, not assigned to a service. */
export function removalAtOf(zone: DnsZoneRecord, grants: readonly DnsZoneGrantRecord[], days: number): string | null {
  if (
    days === 0 ||
    zone.createdBy !== 'customer' ||
    !(zone.createdAtProvider || zone.customerDnsAccountId) ||
    zone.activatedAt ||
    zone.status === 'active' ||
    grants.length > 0
  ) {
    return null;
  }

  return removalDate(zone.createdAt, zone.expiryWarnedAt ?? Date.now(), days).toISOString();
}

export function accountView(zone: DnsZoneRecord, accounts: DnsAccountSummaries): DnsDomainAccountView | null {
  const account = zone.customerDnsAccountId ? accounts.get(zone.customerDnsAccountId) : undefined;

  return account ? { id: account.id, name: account.name, status: account.status } : null;
}

export function serviceView(
  grant: DnsZoneGrantRecord,
  services: DnsServicesBySubscription,
  options: { removable: boolean },
): DnsDomainServiceView {
  const own = services.get(grant.subscriptionId) ?? [];
  const item = own.find((entry) => entry.provisioningStatus === 'active') ?? null;
  const number = grant.subscription?.number ?? null;

  return {
    grantId: grant.id,
    subscriptionId: grant.subscriptionId,
    itemId: item?.id ?? null,
    name: item?.displayName?.trim() || item?.hostname?.trim() || number || grant.subscriptionId,
    subscriptionNumber: number,
    access: grant.access,
    suspended: own.some((entry) => !!entry.suspendedAt),
    removable: options.removable,
  };
}

/** Why a customer cannot change the records of an own domain. `grants` are those of the domain. */
export function readOnlyReasonOf(
  grants: readonly DnsZoneGrantRecord[],
  services: DnsServicesBySubscription,
  state: DnsCustomerState,
  account: DnsDomainAccountView | null,
): DnsDomainReadOnlyReason {
  if (grants.some((grant) => (services.get(grant.subscriptionId) ?? []).some((item) => !!item.suspendedAt))) {
    return 'suspended';
  }

  if (grants.some((grant) => grant.access === 'read')) return 'access';

  // Nothing can be changed until the customer fixed the credentials.
  if (account?.status === CustomerCloudAccountStatus.INVALID) return 'account';

  if (grants.length > 0) return null;

  // Domains in own accounts can be prepared before a plan offers the add-on.
  if (!(account ? state.allowDnsAccounts : state.available)) return 'unavailable';

  return state.defaultAccess === 'read' ? 'access' : null;
}

/** Customers only delete domains they added themselves. */
export const isDeletableBy = (zone: DnsZoneRecord, userId: string): boolean =>
  zone.ownerUserId === userId && zone.createdBy === 'customer';

/** What is the same for customers and admins. */
export function baseDomainView(
  zone: DnsZoneRecord,
  accounts: DnsAccountSummaries,
): Omit<DnsDomainView, 'services' | 'writable' | 'readOnlyReason' | 'assignable' | 'deletable' | 'removalAt'> {
  return {
    id: zone.id,
    type: 'own',
    name: zone.name,
    parentZone: null,
    dnsAccount: accountView(zone, accounts),
    status: zone.status,
    nameservers: zone.nameservers ?? [],
    createdBy: zone.createdBy,
    createdAt: new Date(zone.createdAt).toISOString(),
    lastVerifiedAt: zone.lastVerifiedAt ? new Date(zone.lastVerifiedAt).toISOString() : null,
  };
}

/** An own domain as its customer sees it. */
export function ownDomainView(
  zone: DnsZoneRecord,
  grants: readonly DnsZoneGrantRecord[],
  context: {
    readonly userId: string;
    readonly state: DnsCustomerState;
    readonly services: DnsServicesBySubscription;
    readonly accounts: DnsAccountSummaries;
    readonly pendingDays: number;
  },
): DnsDomainView {
  const { userId, state, services } = context;
  const base = baseDomainView(zone, context.accounts);
  const readOnlyReason = readOnlyReasonOf(grants, services, state, base.dnsAccount);

  return {
    ...base,
    services: grants.map((grant) =>
      serviceView(grant, services, {
        removable:
          grant.origin !== 'admin' &&
          readOnlyReason !== 'suspended' &&
          !(grant.access === 'read' && state.defaultAccess === 'write'),
      }),
    ),
    writable: readOnlyReason === null,
    readOnlyReason,
    assignable: zone.ownerUserId === userId && readOnlyReason !== 'suspended' && readOnlyReason !== 'unavailable',
    deletable: grants.length === 0 && isDeletableBy(zone, userId),
    removalAt: removalAtOf(zone, grants, context.pendingDays),
  };
}

/** A subdomain of a shared zone as its customer sees it. */
export function subdomainView(
  grant: DnsZoneGrantRecord,
  zone: DnsZoneRecord,
  services: DnsServicesBySubscription,
): DnsDomainView {
  const service = serviceView(grant, services, { removable: false });
  const readOnlyReason = subdomainReadOnlyReason(grant, service);

  return {
    id: grant.id,
    type: 'subdomain',
    name: `${grant.label}.${zone.name}`,
    parentZone: zone.name,
    dnsAccount: null,
    status: zone.status,
    nameservers: [],
    services: [service],
    writable: readOnlyReason === null,
    readOnlyReason,
    assignable: false,
    deletable: false,
    createdBy: null,
    createdAt: new Date(grant.createdAt).toISOString(),
    lastVerifiedAt: null,
    removalAt: null,
  };
}

function subdomainReadOnlyReason(grant: DnsZoneGrantRecord, service: DnsDomainServiceView): DnsDomainReadOnlyReason {
  if (service.suspended) return 'suspended';

  if (grant.access === 'read') return 'access';

  return service.itemId ? null : 'unavailable';
}
