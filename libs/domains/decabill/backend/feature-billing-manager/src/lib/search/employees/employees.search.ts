import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { EmployeeProfileEntity } from '../../entities/employee-profile.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import { mapEmployeeProfileToSearchDocument } from './employees-search-document.utils';
import { EMPLOYEE_PROFILES_SEARCH } from './employees-search.constants';

export const employeeIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, EMPLOYEE_PROFILES_SEARCH, EmployeeProfileEntity, mapEmployeeProfileToSearchDocument),
];
