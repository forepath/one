import { ClientAgentsController } from '../../controllers/client-agents.controller';
import { AssistantConfigurationsService } from '../../services/assistant-configurations.service';
import { ClientAgentProxyService } from '../../services/client-agent-proxy.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `agents` adds to the module. */
export const AGENTS_PARTS: ModuleParts = {
  controllers: [ClientAgentsController],
  providers: [ClientAgentProxyService, AssistantConfigurationsService],
  exports: [ClientAgentProxyService, AssistantConfigurationsService],
};
