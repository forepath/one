import { randomBytes } from 'node:crypto';

import { GitRepositorySetupMode } from '@agenstra/agents-api';
import type { NewServer } from '@agenstra/provisioning-api';
import { AuthenticationType } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';

/** Network of the agent manager and its environments on the server. */
const NETWORK = 'agent-manager-network';

/**
 * Text for the compose file. JSON is valid YAML, its escaped line breaks can neither end the file nor add keys, and
 * doubled dollar signs are not replaced by variables.
 */
function quote(value: string): string {
  return JSON.stringify(value).replace(/\$/g, '$$$$');
}

function quotedLines(variables: Record<string, string | undefined>): string[] {
  return Object.entries(variables).flatMap(([name, value]) => (value ? [`${name}: ${quote(value)}`] : []));
}

function listSignInVariables(server: NewServer, defaultIssuer: string | undefined): string[] {
  const { authenticationType, apiKey, oidcClientId, oidcClientSecret, oidcIssuer } = server;

  if (authenticationType === AuthenticationType.API_KEY) {
    if (!apiKey) throw new BadRequestException('API key is required for API_KEY authentication type');

    return quotedLines({ STATIC_API_KEY: apiKey });
  }

  if (authenticationType !== AuthenticationType.OIDC) return [];

  if (!oidcClientId || !oidcClientSecret) {
    throw new BadRequestException('OIDC client ID and secret are required for OIDC authentication type');
  }

  const issuer = oidcIssuer?.trim() || defaultIssuer;

  if (!issuer) {
    throw new BadRequestException('OIDC issuer is required because OIDC_ISSUER is not configured on the controller');
  }

  // The agent manager only accepts tokens of the client of this application, and checks them without the OpenID
  // provider. It never gets the secret, otherwise a stolen server could create tokens that others accept.
  return [
    'AUTHENTICATION_METHOD: oidc',
    `OIDC_ISSUER: ${quote(issuer)}`,
    'OIDC_TOKEN_VALIDATION: OFFLINE',
    `OIDC_AUTHORIZED_PARTIES: ${quote(oidcClientId)}`,
  ];
}

function listRepositoryVariables(server: NewServer): string[] {
  if (server.gitRepositorySetupMode === GitRepositorySetupMode.EMPTY) {
    return [`GIT_REPOSITORY_SETUP_MODE: ${GitRepositorySetupMode.EMPTY}`];
  }

  return quotedLines({
    GIT_REPOSITORY_URL: server.gitRepositoryUrl,
    GIT_USERNAME: server.gitUsername,
    GIT_TOKEN: server.gitToken,
    GIT_PASSWORD: server.gitPassword,
    GIT_PRIVATE_KEY: server.gitPrivateKey,
  });
}

function listEnvironmentVariables(server: NewServer): string[] {
  const { agentDefaultImage, autoEnrichEnabledGlobal: enriches, autoEnrichVectorMaxCosineDistance: distance } = server;

  return [
    ...quotedLines({ AGENT_DEFAULT_IMAGE: agentDefaultImage }),
    ...(enriches === 'true' || enriches === 'false' ? [`AUTO_ENRICH_ENABLED_GLOBAL: ${enriches}`] : []),
    ...(distance !== undefined && Number.isFinite(distance) && distance >= 0 && distance <= 2
      ? [`AUTO_ENRICH_VECTOR_MAX_COSINE_DISTANCE: ${distance}`]
      : []),
  ];
}

/**
 * Lines of YAML with the configuration of a new agent manager. Throws `BadRequestException` when something for the
 * sign-in is missing.
 */
export function listAgentManagerVariables(server: NewServer, defaultIssuer: string | undefined): string[] {
  return [
    ...listSignInVariables(server, defaultIssuer),
    ...listRepositoryVariables(server),
    ...listEnvironmentVariables(server),
    // Environments reach the tools of the agent manager over its network, and prove with tokens who they are
    `AGENT_DOCKER_NETWORK: ${NETWORK}`,
    'AGENT_CONTEXT_MCP_MANAGER_URL: http://agent-manager-api:3000/api',
    `AGENT_CONTEXT_TOKEN_SECRET: ${randomBytes(32).toString('base64url')}`,
  ];
}
