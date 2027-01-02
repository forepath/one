import type { SearchKind } from '@forepath/search-index-api';

export const EMPLOYEE_PROFILES_SEARCH: SearchKind = {
  entityType: 'employee-profiles',
  fields: ['employeeNumber', 'firstName', 'lastName', 'email', 'city', 'country', 'userId', 'id'],
  columns: {
    employeeNumber: (a) => `${a}.employee_number`,
    firstName: (a) => `${a}.first_name`,
    lastName: (a) => `${a}.last_name`,
    email: (a) => `${a}.email`,
    city: (a) => `${a}.city`,
    country: (a) => `${a}.country`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};
