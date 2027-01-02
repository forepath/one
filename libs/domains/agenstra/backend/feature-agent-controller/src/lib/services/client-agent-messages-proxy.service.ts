import { AGENT_MANAGER, type AgentManagerApi, type AgentManagerCall } from '@agenstra/workspaces-api';
import { LatestAgentMessageDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';

@Injectable()
export class ClientAgentMessagesProxyService {
  private readonly logger = new Logger(ClientAgentMessagesProxyService.name);

  constructor(@Inject(AGENT_MANAGER) private readonly manager: AgentManagerApi) {}

  /** Without an answer there is no message, which is not an error for the caller. */
  private async makeRequest<T>(
    clientId: string,
    agentId: string,
    call: Omit<AgentManagerCall, 'path'>,
  ): Promise<T | null> {
    return await this.manager.request<T | null>(
      clientId,
      { ...call, path: `/agents/${agentId}/messages/latest-agent`, defaultTimeout: 60_000 },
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
