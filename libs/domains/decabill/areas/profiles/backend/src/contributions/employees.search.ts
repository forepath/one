import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { EMPLOYEE_PROFILES_SEARCH } from '../constants/employees-search.constants';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { mapEmployeeProfileToSearchDocument } from '../utils/employees-search-document.utils';
import { pageOfTenant } from '../utils/search-rows.utils';

export const employeeIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: EMPLOYEE_PROFILES_SEARCH,
    listDocuments: async (page) => {
      const query = dataSource.getRepository(EmployeeProfileEntity).createQueryBuilder('profile');

      return (await pageOfTenant(query, 'profile.tenant_id', page).getMany()).map(mapEmployeeProfileToSearchDocument);
    },
  },
];
