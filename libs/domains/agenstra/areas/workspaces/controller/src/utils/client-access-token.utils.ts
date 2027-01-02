import { AuthenticationType, type ClientEntity, type OidcClientCredentialsService } from '@forepath/identity/backend';
import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';
import { BadRequestException } from '@nestjs/common';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';

import { createPublicAddressLookup, validateClientEndpointWithDnsOrThrow } from './client-endpoint-security.utils';

export function resolveOidcIssuer(client: Pick<ClientEntity, 'oidcIssuer'>): string | undefined {
  return client.oidcIssuer?.trim() || WORKSPACES_SETTINGS.values.oidcIssuer;
}

/**
 * Operator-configured issuers are trusted (no client-endpoint SSRF policy): the controller's own `OIDC_ISSUER` and
 * `OIDC_TRUSTED_CLIENT_ISSUERS` (comma-separated, e.g. an internal `http://keycloak:8080/realms/x`). Issuers entered
 * by users for a client are only reachable under the client-endpoint SSRF policy.
 */
export function isTrustedOidcIssuer(issuer: string): boolean {
  const normalize = (value: string): string => stripTrailingSlashes(value.trim());
  const trusted = [WORKSPACES_SETTINGS.values.oidcIssuer ?? '', ...WORKSPACES_SETTINGS.values.trustedClientIssuers]
    .map(normalize)
    .filter((value) => value.length > 0);

  return trusted.includes(normalize(issuer));
}

/** Access token for the agent manager of a workspace with OIDC (client credentials grant, any OpenID provider). */
export async function requestClientAccessToken(
  client: ClientEntity,
  credentials: Pick<OidcClientCredentialsService, 'getAccessToken'>,
): Promise<string> {
  if (client.authenticationType !== AuthenticationType.OIDC) {
    throw new BadRequestException('Client is not configured for OIDC authentication');
  }

  if (!client.oidcClientId || !client.oidcClientSecret) {
    throw new BadRequestException('OIDC client credentials are not configured for this client');
  }

  const issuer = resolveOidcIssuer(client);

  if (!issuer) {
    throw new BadRequestException('OIDC issuer is not configured for this client and OIDC_ISSUER is not set');
  }

  return await credentials.getAccessToken({
    issuer,
    clientId: client.oidcClientId,
    clientSecret: client.oidcClientSecret,
    scope: client.oidcScope ?? undefined,
    // Per-client issuers are user supplied: same SSRF policy as client endpoints (operator-set OIDC_ISSUER is trusted).
    assertUrlAllowed: isTrustedOidcIssuer(issuer)
      ? undefined
      : async (url) => {
          await validateClientEndpointWithDnsOrThrow(url);
        },
    // Pin the connection to a validated public address (no DNS rebinding between check and request).
    lookup: isTrustedOidcIssuer(issuer) ? undefined : createPublicAddressLookup(),
  });
}
