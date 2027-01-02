import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { OfferEntity } from '../../offers/entities/offer.entity';
import { listWithUserEmail, ofCustomersInTenant } from '../utils/search-rows.utils';

import { mapOfferToSearchDocument } from './offers-search-document.utils';
import { OFFERS_SEARCH } from './offers-search.constants';

export const offerIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: OFFERS_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(OfferEntity).createQueryBuilder('offer');
      const rows = await listWithUserEmail(ofCustomersInTenant(qb, 'offer.user_id', page));

      return rows.map(({ row, userEmail }) => mapOfferToSearchDocument(row, page.tenantId, { userEmail }));
    },
  },
];
