import type { SearchKind } from '@forepath/search-index-api';

export const OFFERS_SEARCH: SearchKind = {
  entityType: 'offers',
  fields: ['offerNumber', 'customerOrderReference', 'status', 'userEmail', 'userId', 'id'],
  columns: {
    offerNumber: (a) => `${a}.offer_number`,
    customerOrderReference: (a) => `${a}.customer_order_reference`,
    status: (a) => `${a}.status::text`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
