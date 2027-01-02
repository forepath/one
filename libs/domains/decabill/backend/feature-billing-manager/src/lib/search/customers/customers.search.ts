import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { ofCustomersInTenant } from '../utils/search-rows.utils';

import { mapCustomerProfileToSearchDocument } from './customers-search-document.utils';
import { CUSTOMER_PROFILES_SEARCH } from './customers-search.constants';

export const customerIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: CUSTOMER_PROFILES_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(CustomerProfileEntity).createQueryBuilder('profile');
      const rows = await ofCustomersInTenant(qb, 'profile.user_id', page).getMany();

      return rows.map((row) => mapCustomerProfileToSearchDocument(row, page.tenantId));
    },
  },
];
