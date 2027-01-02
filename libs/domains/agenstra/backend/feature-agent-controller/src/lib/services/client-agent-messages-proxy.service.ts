import { LatestAgentMessageDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import type { AgentManagerCall } from '../types/agent-manager-call.types';
import { readRequestTimeout } from '../utils/agent-manager-answers.utils';

@Injectable()
export class ClientAgentMessagesProxyService {
  private readonly logger = new Logger(ClientAgentMessagesProxyService.name);

  constructor(private readonly manager: AgentManagerClient) {}

  /** Without an answer there is no message, which is not an error for the caller. */
  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    call: Omit<AgentManagerCall, 'path'>,
  ): Promise<T | null> {
    return await this.manager.request<T | null>(
      clientId,
      { ...call, path: `/agents/${agentId}/messages/latest-agent`, timeout: readRequestTimeout(60_000) },
      {
        logger: this.logger,
        refusalSubject: null,
        plainMessages: true,
        missingAsNull: true,
        onFailure: ({ response, message }) => {
          if (response?.status !== 404) {
            this.logger.debug(
              `Latest agent message request failed for client ${clientId}, agent ${agentId}: ${message}`,
            );
          }

          return null;
        },
      },
    );
  }

  async getLatestAgentMessage(
    clientId: string,
    agentId: string,
    chatSessionId?: string,
  ): Promise<LatestAgentMessageDto | null> {
    return await this.makeRequest<LatestAgentMessageDto>(clientId, agentId, {
      method: 'GET',
      params: chatSessionId ? { chatSessionId } : undefined,
    });
  }
}
