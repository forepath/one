export const WEBSOCKET_SCOPES = [
  // WebSockets (connect + subscribe). Events stay capped by the domain scopes above (see billing-websocket.scopes.ts).
  'websocket:billing:read',
  'websocket:projects:read',
  'websocket:inventory:read',
  'websocket:live:read',
] as const;
