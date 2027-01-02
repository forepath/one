import { Agent } from 'node:https';

import type { AgentManagerApi, AgentManagerRequest } from '@forepath/agenstra/backend/util-contributor-host';
import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import axios, { type AxiosResponse } from 'axios';

import { ClientsRepository } from '../repositories/clients.repository';
import { getClientEndpointTlsPolicy, validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security';
import { createClientMtlsAuthorizationHeader } from '../utils/client-mtls-authorization';
import { buildClientProxyRequestHeaders } from '../utils/client-proxy-request-headers';

import { ClientsService } from './clients.service';

/** Requests of contributors to the agent manager of a workspace. */
@Injectable()
export class AgentManagerRequestsService implements AgentManagerApi {
  private readonly logger = new Logger(AgentManagerRequestsService.name);

  constructor(
    private readonly clientsService: ClientsService,
    private readonly clientsRepository: ClientsRepository,
  ) {}

  async requestForAgent<T>(clientId: string, agentId: string, request: AgentManagerRequest): Promise<T> {
    const client = await this.clientsRepository.findByIdOrThrow(clientId);

    await validateClientEndpointWithDnsOrThrow(client.endpoint);

    const response = await this.send<T>(client, agentId, request, await this.buildAuthorization(client));

    if (response.status < 400) return response.data;

    const message = (response.data as { message?: string } | undefined)?.message || 'Request failed';

    if (response.status === 404) throw new NotFoundException(message);

    // The agent manager is busy with the environment: try again later.
    if (response.status === 409) throw new ConflictException(message);

    throw new BadRequestException(message);
  }

  private async send<T>(
    client: ClientEntity,
    agentId: string,
    { method, path, data, label }: AgentManagerRequest,
    authorization: string,
  ): Promise<AxiosResponse<T>> {
    const url = `${client.endpoint.replace(/\/$/, '')}/api/agents/${agentId}/${path}`;
    const { rejectUnauthorized } = getClientEndpointTlsPolicy(this.logger);

    try {
      return await axios.request<T>({
        method,
        url,
        ...(data === undefined ? {} : { data }),
        headers: buildClientProxyRequestHeaders(undefined, authorization),
        validateStatus: (status) => status < 500,
        httpsAgent: url.startsWith('https://') ? new Agent({ rejectUnauthorized }) : undefined,
      });
    } catch (error) {
      const message = (error as Error).message || `${label} request failed`;

      this.logger.error(`${label} failed for agent ${agentId}: ${message}`);
      throw new BadRequestException(message);
    }
  }

  private async buildAuthorization(client: ClientEntity): Promise<string> {
    switch (client.authenticationType) {
      case AuthenticationType.API_KEY:
        if (!client.apiKey) throw new BadRequestException('API key is not configured for this client');

        return `Bearer ${client.apiKey}`;
      case AuthenticationType.OIDC:
        return `Bearer ${await this.clientsService.getAccessToken(client.id)}`;
      case AuthenticationType.MTLS:
        return createClientMtlsAuthorizationHeader(client);
      default:
        throw new BadRequestException(`Unsupported authentication type: ${client.authenticationType}`);
    }
  }
}
