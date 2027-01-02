/** Employees are for administrators only. Managers only reach their own record. */
export const PROFILE_SCOPES = [
  'customer_profile:read',
  'customer_profile:write',
  'customer_profile:admin',
  'supplier_profile:admin',
  'employee_profile:admin',
  'references:read',
  'references:write',
  'references:admin',
];
