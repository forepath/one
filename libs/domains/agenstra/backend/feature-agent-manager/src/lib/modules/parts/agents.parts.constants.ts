import { PasswordService } from '@forepath/identity/backend';

import { AgentsController } from '../../controllers/agents.controller';
import { ConfigController } from '../../controllers/config.controller';
import { AgentEntity } from '../../entities/agent.entity';
import { AgentProviderFactory } from '../../providers/agent-provider.factory';
import { AgentsRepository } from '../../repositories/agents.repository';
import { AgentAssistantsService } from '../../services/agent-assistants.service';
import { AgentConfigurationChangesService } from '../../services/agent-configuration-changes.service';
import { AgentRuntimeRefreshService } from '../../services/agent-runtime-refresh.service';
import { AgentsService } from '../../services/agents.service';
import { ConfigService } from '../../services/config.service';
import { EnvironmentProgressService } from '../../services/environment-progress.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `agents` adds to the module. */
export const AGENTS_PARTS: ModuleParts = {
  entities: [AgentEntity],
  controllers: [AgentsController, ConfigController],
  providers: [
    AgentAssistantsService,
    AgentConfigurationChangesService,
    AgentsService,
    EnvironmentProgressService,
    AgentRuntimeRefreshService,
    ConfigService,
    PasswordService,
    AgentsRepository,
    AgentProviderFactory,
  ],
  exports: [
    AgentProviderFactory,
    AgentConfigurationChangesService,
    AgentsService,
    EnvironmentProgressService,
    AgentsRepository,
  ],
};
