import {
  CUSTOMER_NAME,
  from,
  type HostQuickSearchSource,
  ofTenant,
  ownedBy,
  type QuickSearchArea,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';

import { DISPATCHED_SHIPMENT_STATUSES } from '../../shipments/constants/shipment.constants';
import { ShipmentEntity } from '../../shipments/entities/shipment.entity';
import { ArticleOrderEntity } from '../../shop/entities/article-order.entity';

function articleOrders(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'article-orders',
    area,
    scopes: [area === 'admin' ? 'orders:admin' : 'orders:read'],
    scoped: (context) =>
      ownedBy(
        from(context, ArticleOrderEntity, 'o').where('o.tenant_id = :tenantId', { tenantId: getRequiredTenantId() }),
        'o.user_id',
        context,
        area,
      ),
    select: {
      id: 'o.id',
      title: 'o.order_number',
      subtitle:
        area === 'admin'
          ? CUSTOMER_NAME
          : "(SELECT string_agg(l.name, ', ' ORDER BY l.position) FROM billing_article_order_lines l WHERE l.order_id = o.id)",
      number: 'o.order_number',
    },
    columns: [
      'o.order_number',
      "(SELECT string_agg(CONCAT_WS(' ', l.name, l.article_number), ' ') FROM billing_article_order_lines l WHERE l.order_id = o.id)",
    ],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'o.created_at',
  };
}

function shipments(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'shipments',
    area,
    scopes: [area === 'admin' ? 'inventory:admin' : 'orders:read'],
    scoped: (context) => {
      const qb = ofTenant(ShipmentEntity, 'shipment')(context);

      // Customers see a shipment once it is on its way.
      if (area === 'customer') {
        qb.andWhere('shipment.status IN (:...dispatched)', { dispatched: [...DISPATCHED_SHIPMENT_STATUSES] });
      }

      return ownedBy(qb, 'shipment.user_id', context, area);
    },
    select: {
      id: 'shipment.id',
      title: 'shipment.shipment_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'shipment.tracking_number',
      number: 'shipment.shipment_number',
    },
    columns: ['shipment.shipment_number', 'shipment.tracking_number'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'shipment.created_at',
  };
}

export const orderQuickSearchSources = (): HostQuickSearchSource[] => [
  articleOrders('customer'),
  articleOrders('admin'),
  shipments('customer'),
  shipments('admin'),
];
