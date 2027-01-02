import type { SearchKind } from '@forepath/search-index-api';

export const DATEV_EXPORTS_SEARCH: SearchKind = {
  entityType: 'datev-exports',
  fields: ['fileName', 'status', 'scope', 'periodYear', 'periodMonth', 'id'],
  columns: {
    fileName: (a) => `${a}.file_name`,
    status: (a) => `${a}.status::text`,
    scope: (a) => `${a}.scope::text`,
    periodYear: (a) => `CAST(${a}.period_year AS text)`,
    periodMonth: (a) => `CAST(${a}.period_month AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
