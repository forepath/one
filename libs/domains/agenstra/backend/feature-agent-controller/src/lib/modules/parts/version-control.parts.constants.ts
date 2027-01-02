import { ClientsAgentAutomationProxyController } from '../../controllers/clients-agent-automation-proxy.controller';
import { ClientsVcsController } from '../../controllers/clients-vcs.controller';
import { ClientAgentVcsProxyService } from '../../services/client-agent-vcs-proxy.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `version-control` adds to the module. */
export const VERSION_CONTROL_PARTS: ModuleParts = {
  controllers: [ClientsVcsController, ClientsAgentAutomationProxyController],
  providers: [ClientAgentVcsProxyService],
  exports: [ClientAgentVcsProxyService],
};
