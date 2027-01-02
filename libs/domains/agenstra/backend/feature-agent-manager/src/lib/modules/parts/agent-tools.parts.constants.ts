import { AgentsContextClientToolsController } from '../../controllers/agents-context-client-tools.controller';
import { AgentsContextDeploymentsController } from '../../controllers/agents-context-deployments.controller';
import { AgentsContextController } from '../../controllers/agents-context.controller';
import { AgentsHandoffsController } from '../../controllers/agents-handoffs.controller';
import { AgentsTasksController } from '../../controllers/agents-tasks.controller';
import { AgentClientToolsApiService } from '../../services/agent-client-tools-api.service';
import { AgentContextAccessService } from '../../services/agent-context-access.service';
import { AgentContextApiService } from '../../services/agent-context-api.service';
import { AgentContextChangesService } from '../../services/agent-context-changes.service';
import { AgentContextMcpService } from '../../services/agent-context-mcp.service';
import { AgentContextTicketsService } from '../../services/agent-context-tickets.service';
import { AgentDeploymentActionsService } from '../../services/agent-deployment-actions.service';
import { AgentDeploymentsApiService } from '../../services/agent-deployments-api.service';
import { AgentHandoffsApiService } from '../../services/agent-handoffs-api.service';
import { AgentTasksApiService } from '../../services/agent-tasks-api.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `agent-tools` adds to the module. */
export const AGENT_TOOLS_PARTS: ModuleParts = {
  controllers: [
    AgentsContextController,
    AgentsTasksController,
    AgentsHandoffsController,
    AgentsContextDeploymentsController,
    AgentsContextClientToolsController,
  ],
  providers: [
    AgentContextTicketsService,
    AgentContextAccessService,
    AgentContextMcpService,
    AgentContextApiService,
    AgentContextChangesService,
    AgentTasksApiService,
    AgentHandoffsApiService,
    AgentDeploymentsApiService,
    AgentClientToolsApiService,
    AgentDeploymentActionsService,
  ],
  exports: [AgentContextMcpService],
};
