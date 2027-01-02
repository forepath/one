import type { Agent } from 'node:http';

import type { AgentManagerSocketsApi, CallLogger } from '@agenstra/workspaces-api';
import { AuthenticationType, OidcClientCredentialsService } from '@forepath/identity/backend';
import { BadRequestException, Injectable } from '@nestjs/common';

import { ClientsRepository } from '../repositories/clients.repository';
import { requestClientAccessToken } from '../utils/client-access-token.utils';
import {
  createPinnedSocketAgent,
  getClientEndpointTlsPolicy,
  validateClientEndpointWithDnsOrThrow,
} from '../utils/client-endpoint-security.utils';
import { createClientMtlsAuthorizationHeader } from '../utils/client-mtls-authorization.utils';

/** What the live connections to the agent managers of the workspaces need. */
@Injectable()
export class AgentManagerSocketsService implements AgentManagerSocketsApi<Agent> {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly oidcClientCredentials: OidcClientCredentialsService,
  ) {}

  async getAuthorization(clientId: string): Promise<string> {
    const client = await this.clients.getById(clientId);

    switch (client.authenticationType) {
      case AuthenticationType.API_KEY:
        if (!client.apiKey) throw new BadRequestException('API key not configured for client');

        return `Bearer ${client.apiKey}`;
      case AuthenticationType.OIDC:
        return `Bearer ${await requestClientAccessToken(client, this.oidcClientCredentials)}`;
      case AuthenticationType.MTLS:
        return createClientMtlsAuthorizationHeader(client);
      default:
        throw new BadRequestException('Unsupported authentication type');
    }
  }

  async assertAddress(endpoint: string): Promise<void> {
    await validateClientEndpointWithDnsOrThrow(endpoint);
  }

  secure(url: string, logger: CallLogger): { rejectUnauthorized: boolean; agent: Agent } {
    const { rejectUnauthorized } = getClientEndpointTlsPolicy(logger);

    return { rejectUnauthorized, agent: createPinnedSocketAgent(url, rejectUnauthorized) };
  }
}
