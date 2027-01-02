import type { SearchKind } from '@forepath/search-index-api';

export const INVOICES_SEARCH: SearchKind = {
  entityType: 'invoices',
  fields: ['invoiceNumber', 'subscriptionNumber', 'customerOrderReference', 'userEmail', 'status', 'userId', 'id'],
  columns: {
    invoiceNumber: (a) => `${a}.invoice_number`,
    customerOrderReference: (a) => `${a}.customer_order_reference`,
    status: (a) => `${a}.status::text`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
