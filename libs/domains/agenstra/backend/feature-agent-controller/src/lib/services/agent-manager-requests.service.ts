import type { AgentManagerApi, AgentManagerRequest } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';

/** Requests of contributors to the agent manager of a workspace. */
@Injectable()
export class AgentManagerRequestsService implements AgentManagerApi {
  private readonly logger = new Logger(AgentManagerRequestsService.name);

  constructor(private readonly manager: AgentManagerClient) {}

  async requestForAgent<T>(
    clientId: string,
    agentId: string,
    { method, path, data, label }: AgentManagerRequest,
  ): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { method, path: `/agents/${agentId}/${path}`, ...(data === undefined ? {} : { data }) },
      {
        logger: this.logger,
        refusalSubject: null,
        plainMessages: true,
        // The agent manager is busy with the environment: try again later.
        passConflict: true,
        onFailure: (error) => {
          const message = error.message || `${label} request failed`;

          this.logger.error(`${label} failed for agent ${agentId}: ${message}`);
          throw new BadRequestException(message);
        },
      },
    );
  }
}
