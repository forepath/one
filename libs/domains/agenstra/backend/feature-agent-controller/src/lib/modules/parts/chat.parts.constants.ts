import { AttachmentsController } from '../../controllers/attachments.controller';
import { ChatPlanController } from '../../controllers/chat-plan.controller';
import { ClientAgentChatsController } from '../../controllers/client-agent-chats.controller';
import { ClientAgentRepliesController } from '../../controllers/client-agent-replies.controller';
import { AgenstraAttachmentEntity } from '../../entities/agenstra-attachment.entity';
import { ChatPlanActivityEntity } from '../../entities/chat-plan-activity.entity';
import { ChatPlanEntity } from '../../entities/chat-plan.entity';
import { ClientsGateway } from '../../gateways/clients.gateway';
import { AgenstraAttachmentsService } from '../../services/agenstra-attachments.service';
import { AgentContentChangesService } from '../../services/agent-content-changes.service';
import { AgentContextRequestHandlerService } from '../../services/agent-context-request-handler.service';
import { AutoContextResolverService } from '../../services/auto-context-resolver.service';
import { ChatPlanActivityService } from '../../services/chat-plan-activity.service';
import { ChatPlanChatSyncService } from '../../services/chat-plan-chat-sync.service';
import { ChatPlanOrchestratorService } from '../../services/chat-plan-orchestrator.service';
import { ChatPlanRealtimeService } from '../../services/chat-plan-realtime.service';
import { ChatPlanService } from '../../services/chat-plan.service';
import { ClientAgentChatsProxyService } from '../../services/client-agent-chats-proxy.service';
import { ClientAgentMessagesProxyService } from '../../services/client-agent-messages-proxy.service';
import { ClientAutomationChatRealtimeService } from '../../services/client-automation-chat-realtime.service';
import { RemoteAgentsSessionService } from '../../services/remote-agents-session.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `chat` adds to the module. */
export const CHAT_PARTS: ModuleParts = {
  entities: [ChatPlanEntity, ChatPlanActivityEntity, AgenstraAttachmentEntity],
  controllers: [ClientAgentChatsController, ClientAgentRepliesController, ChatPlanController, AttachmentsController],
  providers: [
    AgenstraAttachmentsService,
    AutoContextResolverService,
    AgentContextRequestHandlerService,
    AgentContentChangesService,
    ChatPlanService,
    ChatPlanActivityService,
    ChatPlanOrchestratorService,
    RemoteAgentsSessionService,
    ClientAgentChatsProxyService,
    ClientAgentMessagesProxyService,
    ClientsGateway,
    ClientAutomationChatRealtimeService,
    ChatPlanRealtimeService,
    ChatPlanChatSyncService,
  ],
  exports: [ClientAgentChatsProxyService, ClientsGateway],
};
