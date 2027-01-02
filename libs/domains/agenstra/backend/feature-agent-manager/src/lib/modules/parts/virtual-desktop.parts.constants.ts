import { AgentsVncController } from '../../controllers/agents-vnc.controller';
import { VncGateway } from '../../gateways/vnc.gateway';
import { AgentTerminalsService } from '../../services/agent-terminals.service';
import { VncBridgeService } from '../../services/vnc-bridge.service';
import { VncSessionsService } from '../../services/vnc-sessions.service';
import { VncTicketService } from '../../services/vnc-ticket.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `virtual-desktop` adds to the module. */
export const VIRTUAL_DESKTOP_PARTS: ModuleParts = {
  controllers: [AgentsVncController],
  providers: [VncGateway, VncTicketService, VncBridgeService, VncSessionsService, AgentTerminalsService],
};
