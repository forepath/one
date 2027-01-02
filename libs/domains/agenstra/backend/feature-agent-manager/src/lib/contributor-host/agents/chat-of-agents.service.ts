import type {
  AgentContextNames,
  AgentDescriber,
  AgentDescription,
  AgentLifecycleHook,
  AgentPolicyChange,
  AgentPolicyPart,
  StoredAgent,
} from '@agenstra/agents-api';
import { Injectable } from '@nestjs/common';

import type { AgentChatSessionEntity } from '../../entities/agent-chat-session.entity';
import { AgentsGateway } from '../../gateways/agents.gateway';
import { AgentChatSessionsService } from '../../services/agent-chat-sessions.service';
import { AgentMessageFiltersService } from '../../services/agent-message-filters.service';

/** Chats, rules for messages and the sockets of an environment. Moves with the area `chat`. */
@Injectable()
export class ChatOfAgentsService implements AgentLifecycleHook {
  readonly key = 'chat';

  constructor(
    private readonly sessions: AgentChatSessionsService,
    private readonly messageFilters: AgentMessageFiltersService,
    private readonly gateway: AgentsGateway,
  ) {}

  async created({ id }: StoredAgent): Promise<void> {
    await this.sessions.ensurePrimarySession(id);
  }

  async describe({ id }: StoredAgent): Promise<AgentDescription> {
    return await this.describeSessions(id, []);
  }

  async describeAll(agentIds: string[]): Promise<AgentDescriber> {
    const sessions = await this.sessions.getSummariesByAgentIds(agentIds);

    return async ({ id }) => await this.describeSessions(id, sessions.get(id) ?? []);
  }

  /** Applies to the next message, without a restart of the container. */
  async applyPolicy({ agent, messageFilters }: AgentPolicyChange): Promise<AgentPolicyPart> {
    if (messageFilters !== undefined) await this.messageFilters.store(agent.id, messageFilters);

    return {};
  }

  configurationApplied(agentId: string, _names: AgentContextNames): void {
    this.gateway.broadcastConfigurationApplied(agentId);
  }

  /** Environments of earlier releases get their first chat when somebody looks at them. */
  private async describeSessions(agentId: string, loaded: AgentChatSessionEntity[]): Promise<AgentDescription> {
    let sessions = loaded;

    if (!sessions.some(({ kind }) => kind === 'primary')) {
      await this.sessions.ensurePrimarySession(agentId);
      sessions = (await this.sessions.getSummariesByAgentIds([agentId])).get(agentId) ?? [];
    }

    const primary = sessions.find(({ kind }) => kind === 'primary') ?? sessions[0];

    return {
      chats: sessions.map((session) => this.sessions.mapToSummaryDto(session)),
      primaryChatId: primary?.id,
    };
  }
}
