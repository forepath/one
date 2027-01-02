import {
  CUSTOMER_NAME,
  from,
  type HostQuickSearchSource,
  ownedBy,
  type QuickSearchArea,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  CUSTOMER_VISIBLE_INVOICE_STATUSES,
  OPEN_OVERDUE_INVOICE_STATUSES,
} from '../../constants/invoice-status.constants';
import { InvoiceEntity } from '../../entities/invoice.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';

function invoices(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'invoices',
    area,
    scopes: [area === 'admin' ? 'invoices:admin' : 'invoices:read'],
    scoped: (context) => {
      const qb = from(context, InvoiceEntity, 'inv')
        .leftJoin(SubscriptionEntity, 'sub', 'sub.id = inv.subscription_id')
        // Drafts have no number: nothing to show or to jump to.
        .where('inv.invoice_number IS NOT NULL');

      if (area === 'customer') {
        qb.andWhere('inv.status IN (:...visibleStatuses)', { visibleStatuses: CUSTOMER_VISIBLE_INVOICE_STATUSES });
      }

      return ownedBy(qb, 'inv.user_id', context, area);
    },
    select: {
      id: 'inv.id',
      title: 'inv.invoice_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'inv.customer_order_reference',
      number: 'inv.invoice_number',
      ...(area === 'customer'
        ? {
            section: `CASE WHEN inv.status::text IN (${OPEN_OVERDUE_INVOICE_STATUSES.map((status) => `'${status}'`).join(', ')}) THEN 'open' ELSE 'history' END`,
          }
        : {}),
    },
    columns: ['inv.invoice_number', 'inv.customer_order_reference', 'sub.number'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'inv.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'invoices' as const,
            idColumn: 'inv.id',
            fields: ['invoiceNumber', 'subscriptionNumber', 'customerOrderReference', 'userEmail'],
          },
        }
      : {}),
  };
}

export const invoiceQuickSearchSources = (): HostQuickSearchSource[] => [invoices('customer'), invoices('admin')];
