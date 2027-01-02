import {
  CUSTOMER_NAME,
  from,
  type HostQuickSearchSource,
  LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES,
  ownedBy,
  type QuickSearchArea,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';

import { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';
import { legacyServiceBaseDomain } from '../../dns/services/service-hostname-dns.service';
import { BackorderEntity, BackorderStatus } from '../../entities/backorder.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';

const SERVICE_NAME = "COALESCE(NULLIF(TRIM(item.display_name), ''), plan.name)";
const SERVICE_FQDN = "NULLIF(item.hostname, '') || '.' || COALESCE(zone.name, :legacyBaseDomain)";
const SERVICE_NAMES =
  "(SELECT string_agg(si.display_name, ' ') FROM billing_subscription_items si WHERE si.subscription_id = sub.id)";

function services(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'services',
    area,
    scopes: [area === 'admin' ? 'subscriptions:admin' : 'subscriptions:read'],
    scoped: (context) =>
      ownedBy(
        from(context, SubscriptionItemEntity, 'item')
          .innerJoin(SubscriptionEntity, 'sub', 'sub.id = item.subscription_id')
          .innerJoin(ServicePlanEntity, 'plan', 'plan.id = sub.plan_id')
          .leftJoin(DnsZoneEntity, 'zone', 'zone.id = item.dns_zone_id')
          .setParameter('legacyBaseDomain', legacyServiceBaseDomain())
          .where('sub.status IN (:...liveStatuses)', { liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
          .andWhere("(item.provisioning_status <> 'active' OR COALESCE(item.provider_reference, '') <> '')"),
        'sub.user_id',
        context,
        area,
      ),
    select: {
      id: 'item.id',
      title: SERVICE_NAME,
      subtitle: area === 'admin' ? CUSTOMER_NAME : `NULLIF(plan.name, ${SERVICE_NAME})`,
      number: 'sub.number',
      parentId: 'sub.id',
      section: "CASE WHEN item.provisioning_status = 'active' THEN 'detail' END",
    },
    // The names and addresses the service page shows; stored by the last status check, no request to the provider.
    columns: ['item.display_name', 'plan.name', 'sub.number', 'item.hostname'],
    addresses: [SERVICE_FQDN, "item.server_info_snapshot->>'publicIp'", "item.server_info_snapshot->>'privateIp'"],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'item.created_at',
  };
}

function subscriptions(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'subscriptions',
    area,
    scopes: [area === 'admin' ? 'subscriptions:admin' : 'subscriptions:read'],
    scoped: (context) =>
      ownedBy(
        from(context, SubscriptionEntity, 'sub').innerJoin(ServicePlanEntity, 'plan', 'plan.id = sub.plan_id'),
        'sub.user_id',
        context,
        area,
      ),
    select: {
      id: 'sub.id',
      title: 'sub.number',
      subtitle: area === 'admin' ? `CONCAT_WS(', ', plan.name, ${CUSTOMER_NAME})` : 'plan.name',
      number: 'sub.number',
    },
    columns: ['sub.number', 'sub.customer_order_reference', 'plan.name', SERVICE_NAMES],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'sub.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'subscriptions' as const,
            idColumn: 'sub.id',
            fields: ['number', 'customerOrderReference', 'planName', 'serviceNames', 'userEmail'],
          },
        }
      : {}),
  };
}

function backorders(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'backorders',
    area,
    scopes: area === 'admin' ? ['subscriptions:admin', 'orders:admin'] : ['subscriptions:read'],
    scoped: (context) => {
      const qb = from(context, BackorderEntity, 'backorder').innerJoin(
        ServicePlanEntity,
        'plan',
        'plan.id = backorder.plan_id',
      );

      // Finished ones are not on the pages any more.
      qb.where('backorder.status IN (:...openStatuses)', {
        openStatuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING, BackorderStatus.FULFILLING],
      });

      return ownedBy(qb, 'backorder.user_id', context, area);
    },
    select: { id: 'backorder.id', title: 'plan.name', ...(area === 'admin' ? { subtitle: CUSTOMER_NAME } : {}) },
    columns: ['plan.name'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'backorder.created_at',
  };
}

export const subscriptionQuickSearchSources = (): HostQuickSearchSource[] => [
  services('customer'),
  services('admin'),
  subscriptions('customer'),
  subscriptions('admin'),
  backorders('customer'),
  backorders('admin'),
];
