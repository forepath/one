import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { CUSTOMER_PROFILES_SEARCH } from '../constants/customers-search.constants';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { mapCustomerProfileToSearchDocument } from '../utils/customers-search-document.utils';
import { pageOfTenant } from '../utils/search-rows.utils';

export const customerIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: CUSTOMER_PROFILES_SEARCH,
    listDocuments: async (page) => {
      const query = dataSource
        .getRepository(CustomerProfileEntity)
        .createQueryBuilder('profile')
        .innerJoin('users', 'user', 'user.id = profile.user_id');
      const rows = await pageOfTenant(query, 'user.tenant_id', page).getMany();

      return rows.map((row) => mapCustomerProfileToSearchDocument(row, page.tenantId));
    },
  },
];
