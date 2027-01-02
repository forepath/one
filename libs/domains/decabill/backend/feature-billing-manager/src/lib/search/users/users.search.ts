import { UserEntity } from '@forepath/identity/backend';
import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { tenantIndexSource } from '../utils/search-rows.utils';

import { mapUserToSearchDocument } from './users-search-document.utils';
import { USERS_SEARCH } from './users-search.constants';

export const userIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, USERS_SEARCH, UserEntity, mapUserToSearchDocument),
];
