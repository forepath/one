import { catchError, from, map, type Observable, of } from 'rxjs';

import { appSession } from './app-session';
import { type AuthenticationConfig, usesAppSessionJwt } from './auth-environment';
import { API_KEY_STORAGE_KEY, readLocalStorage } from './auth-storage';
import { getMtlsAuthorizationHeader } from './mtls-credential';
import type { OidcAuthService } from './oidc-auth.service';

/**
 * Resolves the `Authorization` header value for API and socket requests from the console's auth mode:
 * - api-key: configured key or the one stored at login
 * - mtls: certificate assertion signed with the certificate selected at login
 * - users / saml: in-memory app session access token, refreshed shortly before it expires (single-flight, see
 *   {@link appSession}); null when there is no session
 * - oidc: current access token (silently renewed)
 * Emits null when there is no credential.
 */
export function resolveAuthorizationHeader$(
  authConfig: AuthenticationConfig,
  oidcAuthService?: Pick<OidcAuthService, 'getToken'> | null,
): Observable<string | null> {
  if (authConfig.type === 'api-key') {
    const apiKey = authConfig.apiKey ?? readLocalStorage(API_KEY_STORAGE_KEY);

    return of(apiKey ? `Bearer ${apiKey}` : null);
  }

  if (authConfig.type === 'mtls') {
    return from(
      getMtlsAuthorizationHeader({
        lifetimeSeconds: authConfig.assertionLifetimeSeconds,
        audience: authConfig.audience,
      }),
    ).pipe(catchError(() => of(null)));
  }

  if (usesAppSessionJwt(authConfig.type)) {
    return from(appSession.getAccessToken()).pipe(
      map((token) => (token ? `Bearer ${token}` : null)),
      catchError(() => of(null)),
    );
  }

  if (authConfig.type === 'oidc' && oidcAuthService) {
    return from(oidcAuthService.getToken()).pipe(
      map((token) => (token ? `Bearer ${token}` : null)),
      catchError(() => of(null)),
    );
  }

  return of(null);
}
