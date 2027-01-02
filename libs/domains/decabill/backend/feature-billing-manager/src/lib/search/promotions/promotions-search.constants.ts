import type { SearchKind } from '@forepath/search-index-api';

export const PROMOTIONS_SEARCH: SearchKind = {
  entityType: 'promotions',
  fields: ['code', 'name', 'description', 'id'],
  columns: {
    code: (a) => `${a}.code`,
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
