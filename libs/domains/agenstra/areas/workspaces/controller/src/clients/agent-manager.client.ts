import { Agent } from 'node:https';

import {
  AGENT_MANAGER_CALL_FAILED,
  type AgentManagerApi,
  type AgentManagerCall,
  type AgentManagerConnection,
  type AgentManagerRequestOptions,
  type AgentManagerResponseOptions,
  messageOf,
} from '@agenstra/workspaces-api';
import { OidcClientCredentialsService } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, type HttpException, Injectable, Logger } from '@nestjs/common';
import axios, { type AxiosError, type AxiosResponse } from 'axios';

import { ClientsRepository } from '../repositories/clients.repository';
import { createAgentManagerError, isTimeout, readRequestTimeout, urlOf } from '../utils/agent-manager-answers.utils';
import { requestClientAccessToken } from '../utils/client-access-token.utils';
import { createClientAuthorizationHeader } from '../utils/client-authorization-header.utils';
import {
  getClientEndpointTlsPolicy,
  validateClientEndpointWithDnsOrThrow,
} from '../utils/client-endpoint-security.utils';
import { buildClientProxyRequestHeaders } from '../utils/client-proxy-request-headers.utils';
import { describeUpstreamFailure } from '../utils/upstream-error-log.utils';

/** All HTTP calls from the agent controller to the agent manager of a workspace. */
@Injectable()
export class AgentManagerClient implements AgentManagerApi {
  private readonly logger = new Logger(AgentManagerClient.name);

  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly oidcClientCredentials: OidcClientCredentialsService,
  ) {}

  /** Checks the address of the workspace and signs in. `anonymous` is for addresses that need no sign-in. */
  async connect(clientId: string, { anonymous = false } = {}): Promise<AgentManagerConnection> {
    const client = await this.clientsRepository.getById(clientId);

    await validateClientEndpointWithDnsOrThrow(client.endpoint);

    const authorization = anonymous
      ? null
      : await createClientAuthorizationHeader(client, () =>
          requestClientAccessToken(client, this.oidcClientCredentials),
        );

    return {
      client: { id: client.id, endpoint: client.endpoint },
      authorization,
      ...getClientEndpointTlsPolicy(this.logger),
    };
  }

  /** The answer as it came. Only answers from 500 and calls without an answer are errors, as axios throws them. */
  async send<T>(
    { client, authorization, rejectUnauthorized }: AgentManagerConnection,
    { path, contentType, timeout, defaultTimeout, anyStatus, headers, ...call }: AgentManagerCall,
  ): Promise<AxiosResponse<T>> {
    const url = urlOf(client, path);
    const limit = timeout ?? (defaultTimeout === undefined ? undefined : readRequestTimeout(defaultTimeout));

    return await axios.request<T>({
      ...call,
      url,
      ...(authorization === null
        ? {}
        : { headers: buildClientProxyRequestHeaders(headers, authorization, contentType) }),
      validateStatus: (status) => anyStatus === true || status < 500,
      ...(limit === undefined ? {} : { timeout: limit }),
      httpsAgent: url.startsWith('https://') ? new Agent({ rejectUnauthorized }) : undefined,
    });
  }

  /** The body of the answer. Refused and failed calls become errors for the user, see the options. */
  async request<T>(
    target: string | AgentManagerConnection,
    call: AgentManagerCall,
    options: AgentManagerRequestOptions<T>,
  ): Promise<T> {
    const connection = typeof target === 'string' ? await this.connect(target) : target;
    const url = urlOf(connection.client, call.path);
    let response: AxiosResponse<T>;

    try {
      this.announce(connection, url, options);
      response = await this.send<T>(connection, call);
    } catch (error) {
      if (options.onFailure) return options.onFailure(error as AxiosError, url);

      throw this.explainFailure(error as AxiosError, connection, url, options);
    }

    if (options.missingAsNull && response.status === 404) return null as T;

    this.assertAccepted(response, url, options);

    return response.data;
  }

  /** Like `request`, for callers that also need the status and the headers. */
  async requestResponse<T>(
    clientId: string,
    call: AgentManagerCall,
    options: AgentManagerResponseOptions,
  ): Promise<AxiosResponse<T>> {
    const connection = await this.connect(clientId);
    const url = urlOf(connection.client, call.path);
    let response: AxiosResponse<T>;

    try {
      this.announce(connection, url, options);
      response = await this.send<T>(connection, call);
    } catch (error) {
      throw this.explainFailure(error as AxiosError, connection, url, options);
    }

    this.assertAccepted(response, url, options);

    return response;
  }

  private announce(
    { client }: AgentManagerConnection,
    url: string,
    { logger, announce }: AgentManagerResponseOptions,
  ): void {
    if (!announce) return;

    const agent = announce.agentId ? `, agent ${announce.agentId}` : '';

    logger.debug(`Proxying ${announce.subject} to ${url} for client ${client.id}${agent}`);
  }

  private assertAccepted(response: AxiosResponse, url: string, options: AgentManagerResponseOptions): void {
    const { status, data } = response;

    if (status < 400 || options.acceptedStatuses?.includes(status)) return;

    const message = options.readMessage?.(response) ?? (messageOf(data) || AGENT_MANAGER_CALL_FAILED);
    const { refusalSubject = 'Request' } = options;

    if (refusalSubject !== null) {
      options.logger.error(`${refusalSubject} to ${url} failed with status ${status}: ${message}`);
    }

    if (status === 409 && options.passConflict) throw new ConflictException(message);

    if (status === 400) throw new BadRequestException(options.describeBadRequest?.(data, message) ?? message);

    throw createAgentManagerError(status, message, options);
  }

  /** The agent manager failed, or did not answer. */
  private explainFailure(
    error: AxiosError,
    { client }: AgentManagerConnection,
    url: string,
    options: AgentManagerResponseOptions,
  ): HttpException {
    const { logger } = options;

    if (error.response) {
      const message =
        options.readMessage?.(error.response) ??
        (messageOf(error.response.data) || error.message || AGENT_MANAGER_CALL_FAILED);

      logger.error(describeUpstreamFailure(url, error.response.status, message));

      return createAgentManagerError(error.response.status, message, options);
    }

    if (!error.request) {
      logger.error(`Error setting up request to ${url}: ${error.message}`);

      return new BadRequestException(`Request setup failed: ${error.message}`);
    }

    if (options.explainTimeout && isTimeout(error)) {
      logger.error(`Request to ${url} timed out after 10 minutes for client ${client.id}`);

      return new BadRequestException(
        'Request timed out after 10 minutes. The operation may still be processing on the remote server.',
      );
    }

    logger.error(`No response received from ${url}: ${error.message}`);

    return new BadRequestException(`Failed to connect to client endpoint: ${error.message}`);
  }
}
