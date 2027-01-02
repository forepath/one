export const NOTIFICATIONS_SCOPES = [
  // Own notification history (stored server events of the account, every role): read = list, write = mark read,
  // remove and clear
  'notifications:read',
  'notifications:write',
] as const;
