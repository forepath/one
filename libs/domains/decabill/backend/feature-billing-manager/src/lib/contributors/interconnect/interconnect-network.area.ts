import {
  HOST_TUNNELS,
  type HostTunnel,
  type HostTunnelSource,
  NETWORK_INTERFACE_OWNERS,
} from '@decabill/network-manager-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_INTERFACE_PREFIX,
  INTERCONNECT_MODULE_KEY,
} from './constants/interconnect.constants';
import { InterconnectContributorModule } from './interconnect.contributor.module';
import { InterconnectTopologyService } from './services/interconnect-topology.service';

/** The links of a server, which the protection of Network must never block. */
@Injectable()
export class InterconnectTunnels implements HostTunnelSource {
  constructor(private readonly topology: InterconnectTopologyService) {}

  async listTunnels(serviceId: string): Promise<HostTunnel[]> {
    return await this.topology.tunnels(serviceId);
  }
}

/** What Interconnect tells Network, until it has a root file of its own. */
export const INTERCONNECT_NETWORK_AREA = defineDecabillArea({
  key: INTERCONNECT_MODULE_KEY,
  imports: [InterconnectContributorModule],
  contributes: [
    NETWORK_INTERFACE_OWNERS({ prefix: INTERCONNECT_INTERFACE_PREFIX, label: INTERCONNECT_DISPLAY_NAME }),
    HOST_TUNNELS(InterconnectTunnels),
  ],
});
