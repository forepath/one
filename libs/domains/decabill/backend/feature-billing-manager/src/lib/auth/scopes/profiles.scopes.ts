export const PROFILES_SCOPES = [
  'customer_profile:read',
  'customer_profile:write',
  'customer_profile:admin',
  'supplier_profile:admin',
  // Employee profiles of admin / manager accounts: the caller's own profile (admins and managers) and, for the
  // admin role only, managing all of them (Employees page; managers are excluded even with this scope)
  'employee_profile:admin',
] as const;
