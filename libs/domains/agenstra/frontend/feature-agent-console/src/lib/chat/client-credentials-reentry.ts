import type {
  ClientAuthenticationType,
  ClientResponseDto,
  UpdateClientDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';

/** Edit-form state of a workspace (authentication type may be cleared while editing). */
export type EditingClientState = Partial<UpdateClientDto & { authenticationType?: ClientAuthenticationType | '' }>;

/** Workspace as loaded when the edit modal opened. */
export type EditingClientOriginal = Pick<
  ClientResponseDto,
  'endpoint' | 'authenticationType' | 'sharedManagerWorkspaceCount'
>;

function normalizeEndpoint(endpoint: string | undefined): string {
  return (endpoint ?? '').trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * Stored credentials are never sent to a changed endpoint / issuer: the API requires them again in the same request
 * when the endpoint, the authentication type or the OIDC issuer changes.
 */
export function clientCredentialsReentryRequired(
  original: EditingClientOriginal | null,
  current: EditingClientState,
): boolean {
  if (!original) {
    return false;
  }

  return (
    normalizeEndpoint(current.endpoint) !== normalizeEndpoint(original.endpoint) ||
    (!!current.authenticationType && current.authenticationType !== original.authenticationType) ||
    (current.authenticationType === 'oidc' && !!current.oidcIssuer?.trim())
  );
}

/** True when re-entry is required but the credentials of the selected authentication type are incomplete. */
export function clientCredentialsReentryMissing(
  original: EditingClientOriginal | null,
  current: EditingClientState,
): boolean {
  if (!clientCredentialsReentryRequired(original, current)) {
    return false;
  }

  switch (current.authenticationType) {
    case 'api_key':
      return !current.apiKey;
    case 'oidc':
      return !current.oidcClientId || !current.oidcClientSecret;
    case 'mtls':
      return !current.mtlsCertificate || !current.mtlsPrivateKey;
    default:
      return false;
  }
}
