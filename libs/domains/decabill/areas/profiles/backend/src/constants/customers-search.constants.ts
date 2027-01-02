import type { SearchKind } from '@forepath/search-index-api';

export const CUSTOMER_PROFILES_SEARCH: SearchKind = {
  entityType: 'customer-profiles',
  fields: ['customerNumber', 'firstName', 'lastName', 'company', 'email', 'city', 'country', 'vatId', 'userId', 'id'],
  columns: {
    customerNumber: (a) => `${a}.customer_number`,
    firstName: (a) => `${a}.first_name`,
    lastName: (a) => `${a}.last_name`,
    company: (a) => `${a}.company`,
    email: (a) => `${a}.email`,
    city: (a) => `${a}.city`,
    country: (a) => `${a}.country`,
    vatId: (a) => `${a}.vat_id`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
