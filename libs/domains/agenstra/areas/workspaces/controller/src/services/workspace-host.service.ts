import type { HostIsolationCapabilitiesDto } from '@agenstra/containers-api';
import {
  type AgentManagerCall,
  type AgentManagerFailure,
  describeIsolationFailure,
  type WorkspaceHostConfiguration,
} from '@agenstra/workspaces-api';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';
import type { ClientPingResponseDto } from '../dto/client-ping-response.dto';
import { isTimeout, urlOf } from '../utils/agent-manager-answers.utils';

import { AgentManagerInstanceScrapeService } from './agent-manager-instance-scrape.service';

const CONFIG_TIMEOUT_MS = 5000;
const ISOLATION_TIMEOUT_MS = 10_000;
/** It starts containers of every level. */
const ISOLATION_PROBE_TIMEOUT_MS = 5 * 60_000;

function describeConfigurationFailure(clientId: string, { response, request, message }: AgentManagerFailure): string {
  if (response) return `Failed to fetch config for client ${clientId}: ${response.status} ${message}`;

  return request
    ? `No response received when fetching config for client ${clientId}: ${message}`
    : `Error setting up config request for client ${clientId}: ${message}`;
}

/** What the agent manager of a workspace tells about itself and its computer. */
@Injectable()
export class WorkspaceHostService {
  private readonly logger = new Logger(WorkspaceHostService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    private readonly managerStates: AgentManagerInstanceScrapeService,
    @Inject(WORKSPACES_SETTINGS.token) private readonly settings: SettingsOf<typeof WORKSPACES_SETTINGS>,
  ) {}

  /** Never throws: a workspace is shown without its configuration when the agent manager does not answer. */
  async getConfiguration(clientId: string): Promise<WorkspaceHostConfiguration | undefined> {
    try {
      const connection = await this.manager.connect(clientId);
      const url = urlOf(connection.client, '/config');

      this.logger.debug(`Fetching config from ${url} for client ${clientId}`);

      const { status, data } = await this.manager.send<WorkspaceHostConfiguration>(connection, {
        method: 'GET',
        path: '/config',
        timeout: CONFIG_TIMEOUT_MS,
      });

      if (status < 400) return data;

      this.logger.warn(`Failed to fetch config from ${url} for client ${clientId}: status ${status}`);
    } catch (error) {
      this.logger.warn(describeConfigurationFailure(clientId, error as AgentManagerFailure));
    }

    return undefined;
  }

  /**
   * Asks the public health address. Never throws and logs at debug level only, so that the list of workspaces cannot
   * flood the logs.
   */
  async ping(clientId: string): Promise<ClientPingResponseDto> {
    return await this.managerStates.reachability(clientId, () => this.askHealthEndpoint(clientId));
  }

  /** Result of the last check of the computer. */
  async getIsolation(clientId: string): Promise<HostIsolationCapabilitiesDto> {
    return await this.requestIsolation(clientId, { method: 'GET', path: '/isolation', timeout: ISOLATION_TIMEOUT_MS });
  }

  /** Checks the computer again. */
  async probeIsolation(clientId: string): Promise<HostIsolationCapabilitiesDto> {
    return await this.requestIsolation(clientId, {
      method: 'POST',
      path: '/isolation/probe',
      timeout: ISOLATION_PROBE_TIMEOUT_MS,
    });
  }

  private async requestIsolation(clientId: string, call: AgentManagerCall): Promise<HostIsolationCapabilitiesDto> {
    return await this.manager.request<HostIsolationCapabilitiesDto>(clientId, call, {
      logger: this.logger,
      announce: { subject: 'request' },
      passConflict: true,
      describeBadRequest: describeIsolationFailure,
      explainTimeout: true,
    });
  }

  private async askHealthEndpoint(clientId: string): Promise<ClientPingResponseDto> {
    const checkedAt = new Date().toISOString();
    const timeout = this.settings.pingTimeout;

    try {
      const connection = await this.manager.connect(clientId, { anonymous: true });
      const { status } = await this.manager.send(connection, {
        method: 'GET',
        path: '/health',
        timeout,
        anyStatus: true,
      });

      if (status >= 200 && status < 300) return { reachable: true, checkedAt };

      return { reachable: false, error: `Workspace health check failed (HTTP ${status})`, checkedAt };
    } catch (error) {
      const failure = error as AgentManagerFailure;
      const message = isTimeout(failure)
        ? `Workspace did not respond within ${Math.round(timeout / 1000)}s`
        : `Failed to connect to client endpoint: ${failure.message ?? String(error)}`;

      this.logger.debug(`Ping failed for client ${clientId}: ${message}`);

      return { reachable: false, error: message, checkedAt };
    }
  }
}
