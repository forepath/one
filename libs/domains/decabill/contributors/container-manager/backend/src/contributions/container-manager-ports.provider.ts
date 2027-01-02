import type { PortClaim, PortClaimSource } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ContainerSwarmQueriesService } from '../services/swarms/container-swarm-queries.service';

/** Ports that a server takes as part of a swarm. */
@Injectable()
export class ContainerManagerPortsProvider implements PortClaimSource {
  constructor(private readonly queries: ContainerSwarmQueriesService) {}

  async listPortClaims(serviceId: string): Promise<PortClaim[]> {
    return await this.queries.portClaims(serviceId);
  }
}
