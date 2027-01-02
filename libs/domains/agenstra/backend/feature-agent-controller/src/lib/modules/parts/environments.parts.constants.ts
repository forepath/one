import { ClientAgentEnvironmentVariablesController } from '../../controllers/client-agent-environment-variables.controller';
import { ClientEnvironmentProgressController } from '../../controllers/client-environment-progress.controller';
import { ClientsConfigurationOverridesController } from '../../controllers/clients-configuration-overrides.controller';
import { ClientAgentEnvironmentVariablesProxyService } from '../../services/client-agent-environment-variables-proxy.service';
import { ClientWorkspaceConfigurationOverridesProxyService } from '../../services/client-workspace-configuration-overrides-proxy.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `environments` adds to the module. */
export const ENVIRONMENTS_PARTS: ModuleParts = {
  controllers: [
    ClientEnvironmentProgressController,
    ClientAgentEnvironmentVariablesController,
    ClientsConfigurationOverridesController,
  ],
  providers: [ClientAgentEnvironmentVariablesProxyService, ClientWorkspaceConfigurationOverridesProxyService],
  exports: [ClientAgentEnvironmentVariablesProxyService, ClientWorkspaceConfigurationOverridesProxyService],
};
