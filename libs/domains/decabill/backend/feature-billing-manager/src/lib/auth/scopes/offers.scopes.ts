export const OFFERS_SCOPES = [
  // Offers; admin: create, archive, send (email, spooled), mark as sent, record answers
  'offers:read',
  'offers:write',
  'offers:admin',
] as const;
