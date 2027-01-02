import { AgentsEnvironmentVariablesController } from '../../controllers/agents-environment-variables.controller';
import { WorkspaceConfigurationOverridesController } from '../../controllers/workspace-configuration-overrides.controller';
import { AgentEnvironmentVariableEntity } from '../../entities/agent-environment-variable.entity';
import { WorkspaceConfigurationOverrideEntity } from '../../entities/workspace-configuration-override.entity';
import { AgentEnvironmentVariablesRepository } from '../../repositories/agent-environment-variables.repository';
import { WorkspaceConfigurationOverridesRepository } from '../../repositories/workspace-configuration-overrides.repository';
import { AgentEnvironmentVariablesService } from '../../services/agent-environment-variables.service';
import { WorkspaceConfigurationOverridesService } from '../../services/workspace-configuration-overrides.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `environments` adds to the module. */
export const ENVIRONMENTS_PARTS: ModuleParts = {
  entities: [AgentEnvironmentVariableEntity, WorkspaceConfigurationOverrideEntity],
  controllers: [AgentsEnvironmentVariablesController, WorkspaceConfigurationOverridesController],
  providers: [
    AgentEnvironmentVariablesService,
    AgentEnvironmentVariablesRepository,
    WorkspaceConfigurationOverridesRepository,
    WorkspaceConfigurationOverridesService,
  ],
  exports: [AgentEnvironmentVariablesService, AgentEnvironmentVariablesRepository],
};
