export const SUBSCRIPTIONS_SCOPES = [
  // Subscriptions, items, servers, containers, backorders, availability; admin: all subscriptions
  'subscriptions:read',
  'subscriptions:write',
  'subscriptions:admin',
] as const;
