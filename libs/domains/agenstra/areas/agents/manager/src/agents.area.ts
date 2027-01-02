import { AGENT_DETAILS, AGENT_RUNTIME, AGENTS, ENVIRONMENT_PROGRESS } from '@agenstra/agents-api';
import { HOST_ISOLATION } from '@agenstra/containers-api';
import {
  AGENT_ASSISTANTS,
  AGENT_CONFIGURATIONS,
  ASSISTANTS,
  CONTAINER_ADDRESSES,
  CONTAINER_EXEC,
  CONTAINER_IMAGES,
  CONTAINER_NETWORKS,
  CONTAINERS,
  defineAgenstraArea,
} from '@forepath/agenstra/backend/util-contributor-host';
import { PasswordService } from '@forepath/identity/backend';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { AGENTS_SETTINGS } from './constants/agents.settings';
import { AgentsController } from './controllers/agents.controller';
import { ConfigController } from './controllers/config.controller';
import { AgentEntity } from './entities/agent.entity';
import { AgentsRepository } from './repositories/agents.repository';
import { AgentAssistantsService } from './services/agent-assistants.service';
import { AgentChangesService } from './services/agent-changes.service';
import { AgentConfigurationChangesService } from './services/agent-configuration-changes.service';
import { AgentContainersService } from './services/agent-containers.service';
import { AgentCreationService } from './services/agent-creation.service';
import { AgentDetailsService } from './services/agent-details.service';
import { AgentIsolationService } from './services/agent-isolation.service';
import { AgentLifecycleService } from './services/agent-lifecycle.service';
import { AgentModelsService } from './services/agent-models.service';
import { AgentRuntimeService } from './services/agent-runtime.service';
import { AgentVariablesService } from './services/agent-variables.service';
import { AgentsApiService } from './services/agents-api.service';
import { AgentsStartupService } from './services/agents-startup.service';
import { AssistantsService } from './services/assistants.service';
import { ConfigService } from './services/config.service';
import { EnvironmentProgressService } from './services/environment-progress.service';
import { WorkerContainersService } from './services/worker-containers.service';

export default defineAgenstraArea({
  key: 'agents',
  requires: [HOST_ISOLATION, CONTAINERS, CONTAINER_EXEC, CONTAINER_IMAGES, CONTAINER_NETWORKS, CONTAINER_ADDRESSES],
  provides: [
    provideApi(AGENTS, AgentsApiService),
    provideApi(AGENT_DETAILS, AgentDetailsService),
    provideApi(AGENT_RUNTIME, AgentRuntimeService),
    provideApi(ENVIRONMENT_PROGRESS, EnvironmentProgressService),
    provideApi(ASSISTANTS, AssistantsService),
    provideApi(AGENT_ASSISTANTS, AgentAssistantsService),
    provideApi(AGENT_CONFIGURATIONS, AgentConfigurationChangesService),
  ],
  settings: AGENTS_SETTINGS,
  entities: [AgentEntity],
  controllers: [AgentsController, ConfigController],
  providers: [
    AgentChangesService,
    AgentContainersService,
    AgentCreationService,
    AgentIsolationService,
    AgentLifecycleService,
    AgentModelsService,
    AgentsRepository,
    AgentsStartupService,
    AgentVariablesService,
    ConfigService,
    PasswordService,
    WorkerContainersService,
  ],
});
