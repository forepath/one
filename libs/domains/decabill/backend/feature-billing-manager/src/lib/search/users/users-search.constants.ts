import type { SearchKind } from '@forepath/search-index-api';

export const USERS_SEARCH: SearchKind = {
  entityType: 'users',
  fields: ['email', 'role', 'id'],
};
