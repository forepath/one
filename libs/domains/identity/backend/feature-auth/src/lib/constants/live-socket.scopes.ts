import { type SocketEventScopes, websocketScope } from '@forepath/identity/backend/util-auth';
import { LIVE_CHANGED_EVENT, LIVE_WATCH_MESSAGE } from '@forepath/shared/backend/util-live';

export const LIVE_WEBSOCKET = 'live';

/** Without the scope of an area, an access token does not learn about its changes. */
export const LIVE_SOCKET_INBOUND_SCOPES: SocketEventScopes = {
  [LIVE_WATCH_MESSAGE]: [websocketScope(LIVE_WEBSOCKET, 'read')],
};
export const LIVE_SOCKET_OUTBOUND_SCOPES: SocketEventScopes = {
  [LIVE_CHANGED_EVENT]: [websocketScope(LIVE_WEBSOCKET, 'read')],
};
