import type { SearchKind } from '@forepath/search-index-api';

export const DOCUMENTS_SEARCH: SearchKind = {
  entityType: 'documents',
  fields: ['number', 'title', 'status', 'language', 'customerUserId', 'id'],
  columns: {
    number: (a) => `${a}.number`,
    title: (a) => `${a}.title`,
    status: (a) => `${a}.status::text`,
    language: (a) => `${a}.language`,
    customerUserId: (a) => `CAST(${a}.customer_user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const DOCUMENT_TEMPLATES_SEARCH: SearchKind = {
  entityType: 'document-templates',
  fields: ['number', 'name', 'id'],
  columns: {
    number: (a) => `${a}.number`,
    name: (a) => `${a}.name`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const DOCUMENT_BUILDING_BLOCKS_SEARCH: SearchKind = {
  entityType: 'document-building-blocks',
  fields: ['number', 'name', 'category', 'id'],
  columns: {
    number: (a) => `${a}.number`,
    name: (a) => `${a}.name`,
    category: (a) => `${a}.category`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
