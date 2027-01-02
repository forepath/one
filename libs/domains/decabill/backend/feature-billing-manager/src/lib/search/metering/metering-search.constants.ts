import type { SearchKind } from '@forepath/search-index-api';

export const METERS_SEARCH: SearchKind = {
  entityType: 'meters',
  fields: ['key', 'name', 'description', 'unitLabel', 'id'],
  columns: {
    key: (a) => `${a}.key`,
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    unitLabel: (a) => `${a}.unit_label`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
