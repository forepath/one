import {
  CUSTOMER_NAME,
  HOST_TABLES,
  ofTenant,
  ownedBy,
  type QuickSearchSource,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';

import { DNS_MANAGER_MODULE_KEY, DNS_MANAGER_NAVIGATION_ENTRY_ID } from './dns-manager.constants';

const zones = {
  type: `${DNS_MANAGER_MODULE_KEY}.zone`,
  page: DNS_MANAGER_NAVIGATION_ENTRY_ID,
  columns: ['zone.name'],
  orderBy: 'zone.updated_at',
  domainNames: true,
} as const;

/** DNS zones and subdomains of the quick search, with the conditions of the DNS page and the zone administration. */
export const DNS_QUICK_SEARCH: readonly QuickSearchSource[] = [
  {
    ...zones,
    area: 'customer',
    scopes: ['dns:read'],
    // Own domains, and domains an admin assigned to one of the customer's services.
    scoped: (context) =>
      ofTenant(
        HOST_TABLES.dnsZones,
        'zone',
      )(context)
        .andWhere("zone.kind = 'customer'")
        .andWhere(
          `(zone.owner_user_id = :ownUserId OR EXISTS (
            SELECT 1 FROM billing_dns_zone_grants g JOIN billing_subscriptions s ON s.id = g.subscription_id
             WHERE g.zone_id = zone.id AND g.scope = 'zone' AND g.tenant_id = zone.tenant_id
               AND s.user_id = :ownUserId))`,
          { ownUserId: context.userId },
        ),
    select: { id: 'zone.id', title: 'zone.name' },
  },
  {
    ...zones,
    area: 'admin',
    scopes: ['dns:admin'],
    scoped: (context) =>
      ofTenant(
        HOST_TABLES.dnsZones,
        'zone',
      )(context).leftJoin(HOST_TABLES.customerProfiles, 'customer', 'customer.user_id = zone.owner_user_id'),
    select: { id: 'zone.id', title: 'zone.name', subtitle: CUSTOMER_NAME },
    ...SHOWS_CUSTOMER,
  },
  {
    type: `${DNS_MANAGER_MODULE_KEY}.subdomain`,
    page: DNS_MANAGER_NAVIGATION_ENTRY_ID,
    area: 'customer',
    scopes: ['dns:read'],
    scoped: (context) =>
      ownedBy(
        ofTenant(HOST_TABLES.dnsZoneGrants, 'subdomain')(context)
          .innerJoin(HOST_TABLES.dnsZones, 'zone', 'zone.id = subdomain.zone_id')
          .innerJoin(HOST_TABLES.subscriptions, 'sub', 'sub.id = subdomain.subscription_id')
          .andWhere("subdomain.scope = 'subdomain'"),
        'sub.user_id',
        context,
        'customer',
      ),
    select: {
      id: 'subdomain.id',
      title: "subdomain.label || '.' || zone.name",
      parentId: 'sub.id',
      itemId:
        '(SELECT i.id FROM billing_subscription_items i WHERE i.subscription_id = sub.id ORDER BY i.created_at LIMIT 1)',
    },
    columns: ["subdomain.label || '.' || zone.name"],
    orderBy: 'subdomain.created_at',
    domainNames: true,
  },
];
