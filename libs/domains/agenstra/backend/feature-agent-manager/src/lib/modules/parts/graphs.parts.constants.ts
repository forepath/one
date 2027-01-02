import { AgentsGraphContextController } from '../../controllers/agents-graph-context.controller';
import { AgentGraphsComposeController, AgentsGraphController } from '../../controllers/agents-graph.controller';
import { AgentGraphPromptEntity } from '../../entities/agent-graph-prompt.entity';
import { AgentGraphEntity } from '../../entities/agent-graph.entity';
import { AgentGraphPromptsRepository } from '../../repositories/agent-graph-prompts.repository';
import { AgentGraphsRepository } from '../../repositories/agent-graphs.repository';
import { AgentGraphAccessService } from '../../services/agent-graph-access.service';
import { AgentGraphCollectorService } from '../../services/agent-graph-collector.service';
import { AgentGraphReferencesService } from '../../services/agent-graph-references.service';
import { AgentGraphService } from '../../services/agent-graph.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `graphs` adds to the module. */
export const GRAPHS_PARTS: ModuleParts = {
  entities: [AgentGraphEntity, AgentGraphPromptEntity],
  controllers: [AgentsGraphController, AgentGraphsComposeController, AgentsGraphContextController],
  providers: [
    AgentGraphService,
    AgentGraphCollectorService,
    AgentGraphReferencesService,
    AgentGraphAccessService,
    AgentGraphsRepository,
    AgentGraphPromptsRepository,
  ],
};
