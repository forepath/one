import { ClientAgentVncController } from '../../controllers/client-agent-vnc.controller';
import { VncGateway } from '../../gateways/vnc.gateway';
import { ClientAgentVncProxyService } from '../../services/client-agent-vnc-proxy.service';
import { ControllerVncTicketService } from '../../services/controller-vnc-ticket.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `virtual-desktop` adds to the module. */
export const VIRTUAL_DESKTOP_PARTS: ModuleParts = {
  controllers: [ClientAgentVncController],
  providers: [ClientAgentVncProxyService, ControllerVncTicketService, VncGateway],
};
