import {
  CUSTOMER_NAME,
  from,
  type HostQuickSearchSource,
  ownedBy,
  type QuickSearchArea,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';

import { OfferStatus } from '../../offers/constants/offer-status.constants';
import { OfferEntity } from '../../offers/entities/offer.entity';

function offers(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'offers',
    area,
    scopes: [area === 'admin' ? 'offers:admin' : 'offers:read'],
    scoped: (context) => {
      const qb = from(context, OfferEntity, 'offer').where('offer.offer_number IS NOT NULL');

      if (area === 'customer') {
        qb.andWhere('offer.status IN (:...visibleStatuses)', {
          visibleStatuses: [OfferStatus.ARCHIVED, OfferStatus.ACCEPTED, OfferStatus.DECLINED, OfferStatus.EXPIRED],
        });
      }

      return ownedBy(qb, 'offer.user_id', context, area);
    },
    select: {
      id: 'offer.id',
      title: 'offer.offer_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'offer.customer_order_reference',
      number: 'offer.offer_number',
      ...(area === 'customer'
        ? { section: `CASE WHEN offer.status::text = '${OfferStatus.ARCHIVED}' THEN 'open' ELSE 'history' END` }
        : {}),
    },
    columns: ['offer.offer_number', 'offer.customer_order_reference'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'offer.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'offers' as const,
            idColumn: 'offer.id',
            fields: ['offerNumber', 'customerOrderReference', 'userEmail'],
          },
        }
      : {}),
  };
}

export const offerQuickSearchSources = (): HostQuickSearchSource[] => [offers('customer'), offers('admin')];
