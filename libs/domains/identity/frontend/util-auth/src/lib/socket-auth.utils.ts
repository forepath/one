import { appSession } from './app-session';
import { type AuthenticationConfig, usesAppSessionJwt } from './auth-environment';
import { getMtlsAuthorizationHeader } from './mtls-credential';

/** Socket.IO handshake `auth` payload. */
export type SocketAuthPayload = Record<string, unknown>;

/** Socket.IO `auth` option: a static payload, or a callback socket.io-client runs before every (re)connect. */
export type SocketAuthOption = SocketAuthPayload | ((callback: (payload: SocketAuthPayload) => void) => void);

/**
 * Socket.IO `auth` option carrying the console credential (`Authorization`) plus `extra` handshake fields.
 *
 * - mtls: a callback that signs a fresh certificate assertion for every handshake. Assertions are short-lived, so a
 *   static value would fail every automatic reconnect after a couple of minutes.
 * - users / saml: a callback that reads the current session access token (refreshed when needed) for every
 *   handshake; access tokens live 15 minutes, so the `authorization` resolved at connect time would fail later
 *   reconnects (`authorization` is ignored).
 * - other modes: the static payload `{ Authorization: authorization, ...extra }` (unchanged behaviour).
 */
export function createSocketAuthOption(
  authConfig: AuthenticationConfig,
  authorization: string,
  extra: SocketAuthPayload = {},
): SocketAuthOption {
  if (usesAppSessionJwt(authConfig.type)) {
    return (callback) => {
      void appSession
        .getAccessToken()
        .catch(() => null)
        .then((token) => callback(token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra }));
    };
  }

  if (authConfig.type !== 'mtls') {
    return { Authorization: authorization, ...extra };
  }

  return (callback) => {
    void getMtlsAuthorizationHeader({
      lifetimeSeconds: authConfig.assertionLifetimeSeconds,
      audience: authConfig.audience,
    })
      .catch(() => null)
      .then((current) => callback(current ? { Authorization: current, ...extra } : { ...extra }));
  };
}
