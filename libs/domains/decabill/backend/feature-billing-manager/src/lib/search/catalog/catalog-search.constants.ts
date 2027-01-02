import type { SearchKind } from '@forepath/search-index-api';

export const SERVICE_PLANS_SEARCH: SearchKind = {
  entityType: 'service-plans',
  fields: ['name', 'description', 'id'],
  columns: {
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const SERVICE_TYPES_SEARCH: SearchKind = {
  entityType: 'service-types',
  fields: ['key', 'name', 'description', 'provider', 'id'],
  columns: {
    key: (a) => `${a}.key`,
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    provider: (a) => `${a}.provider`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const ADDONS_SEARCH: SearchKind = {
  entityType: 'addons',
  fields: ['key', 'name', 'description', 'id'],
  columns: {
    key: (a) => `${a}.key`,
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const SCRIPTS_SEARCH: SearchKind = {
  entityType: 'scripts',
  fields: ['key', 'name', 'description', 'provisioningMode', 'id'],
  columns: {
    key: (a) => `${a}.key`,
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    provisioningMode: (a) => `${a}.provisioning_mode`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
