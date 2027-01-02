export const INVOICES_SCOPES = [
  // Invoices; write: pay; admin: issue/void/manual invoices, send (email, spooled) and mark as sent
  'invoices:read',
  'invoices:write',
  'invoices:admin',
] as const;
