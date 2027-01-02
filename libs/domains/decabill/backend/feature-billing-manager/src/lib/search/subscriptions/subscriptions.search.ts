import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { BackorderEntity } from '../../entities/backorder.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { listWithUserEmail, ofCustomersInTenant } from '../utils/search-rows.utils';

import { findServiceNames } from './service-names.utils';
import { mapBackorderToSearchDocument, mapSubscriptionToSearchDocument } from './subscriptions-search-document.utils';
import { BACKORDERS_SEARCH, SUBSCRIPTIONS_SEARCH } from './subscriptions-search.constants';

export const subscriptionIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: SUBSCRIPTIONS_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(SubscriptionEntity).createQueryBuilder('subscription');
      const rows = await listWithUserEmail(
        ofCustomersInTenant(qb, 'subscription.user_id', page).leftJoinAndSelect('subscription.plan', 'plan'),
      );
      const serviceNames = await findServiceNames(
        dataSource,
        rows.map(({ row }) => row.id),
      );

      return rows.map(({ row, userEmail }) =>
        mapSubscriptionToSearchDocument(row, page.tenantId, {
          userEmail,
          planName: row.plan?.name,
          serviceNames: serviceNames.get(row.id),
        }),
      );
    },
    // Whoever changes a subscription does not know the names of its services. Without this they would leave the index.
    complete: async (document) => {
      if ('serviceNames' in document) return document;

      const serviceNames = (await findServiceNames(dataSource, [document.id])).get(document.id);

      return serviceNames ? { ...document, serviceNames } : document;
    },
  },
  {
    kind: BACKORDERS_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(BackorderEntity).createQueryBuilder('backorder');
      const rows = await ofCustomersInTenant(qb, 'backorder.user_id', page).getMany();

      return rows.map((row) => mapBackorderToSearchDocument(row, page.tenantId));
    },
  },
];
