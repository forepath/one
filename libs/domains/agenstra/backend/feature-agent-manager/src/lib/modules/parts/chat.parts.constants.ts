import { DynamicProviderLoaderService } from '@forepath/shared/backend/util-dynamic-provider-registry';

import { AgentsChatSessionsController } from '../../controllers/agents-chat-sessions.controller';
import { AgentsMessagesController } from '../../controllers/agents-messages.controller';
import { AgentsPermissionsController } from '../../controllers/agents-permissions.controller';
import { AgentChatSessionEntity } from '../../entities/agent-chat-session.entity';
import { AgentMessageEventEntity } from '../../entities/agent-message-event.entity';
import { AgentMessageEntity } from '../../entities/agent-message.entity';
import { AgentsGateway } from '../../gateways/agents.gateway';
import { ChatFilterFactory } from '../../providers/chat-filter.factory';
import {
  NoopOutboundAgentEventPublisher,
  OutboundAgentEventPublisher,
} from '../../providers/outbound-agent-event-publisher';
import { AgentChatSessionsRepository } from '../../repositories/agent-chat-sessions.repository';
import { AgentMessageEventsRepository } from '../../repositories/agent-message-events.repository';
import { AgentMessagesRepository } from '../../repositories/agent-messages.repository';
import { AgentActiveTurnsService } from '../../services/agent-active-turns.service';
import { AgentChatSessionsService } from '../../services/agent-chat-sessions.service';
import { AgentMessageEventsService } from '../../services/agent-message-events.service';
import { AgentMessageFiltersService } from '../../services/agent-message-filters.service';
import { AgentMessagesService } from '../../services/agent-messages.service';
import { AgentSessionHydrationService } from '../../services/agent-session-hydration.service';
import { AgentToolCallsService } from '../../services/agent-tool-calls.service';
import { DynamicChatFiltersService } from '../../services/dynamic-chat-filters.service';
import { PromptContextComposerService } from '../../services/prompt-context-composer.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `chat` adds to the module. */
export const CHAT_PARTS: ModuleParts = {
  entities: [AgentMessageEntity, AgentMessageEventEntity, AgentChatSessionEntity],
  controllers: [AgentsPermissionsController, AgentsMessagesController, AgentsChatSessionsController],
  providers: [
    AgentsGateway,
    AgentMessagesService,
    PromptContextComposerService,
    AgentActiveTurnsService,
    AgentToolCallsService,
    AgentMessageEventsService,
    AgentSessionHydrationService,
    AgentChatSessionsService,
    AgentMessagesRepository,
    AgentMessageEventsRepository,
    AgentChatSessionsRepository,
    { provide: OutboundAgentEventPublisher, useClass: NoopOutboundAgentEventPublisher },
    ChatFilterFactory,
    AgentMessageFiltersService,
    DynamicProviderLoaderService,
    DynamicChatFiltersService,
  ],
  exports: [
    ChatFilterFactory,
    OutboundAgentEventPublisher,
    AgentActiveTurnsService,
    AgentMessageFiltersService,
    AgentToolCallsService,
    AgentChatSessionsService,
    AgentMessagesService,
    AgentChatSessionsRepository,
    AgentMessagesRepository,
  ],
};
