import type { SearchKind } from '@forepath/search-index-api';

export const SUBSCRIPTIONS_SEARCH: SearchKind = {
  entityType: 'subscriptions',
  fields: ['number', 'customerOrderReference', 'status', 'planName', 'serviceNames', 'userEmail', 'userId', 'id'],
  columns: {
    number: (a) => `${a}.number`,
    customerOrderReference: (a) => `${a}.customer_order_reference`,
    status: (a) => `${a}.status::text`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const BACKORDERS_SEARCH: SearchKind = {
  entityType: 'backorders',
  fields: ['status', 'failureReason', 'userId', 'planId', 'serviceTypeId', 'id'],
  columns: {
    status: (a) => `${a}.status::text`,
    failureReason: (a) => `${a}.failure_reason`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    planId: (a) => `CAST(${a}.plan_id AS text)`,
    serviceTypeId: (a) => `CAST(${a}.service_type_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
