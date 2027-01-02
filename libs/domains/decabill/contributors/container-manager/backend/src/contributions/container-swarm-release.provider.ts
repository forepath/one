import type { InterconnectUseRelease } from '@decabill/interconnect-api';
import { Injectable } from '@nestjs/common';

import { ContainerSwarmTeardownService } from '../services/swarms/container-swarm-teardown.service';

/** A server of a swarm leaves it in order before it loses the network, because its service ends. */
@Injectable()
export class ContainerSwarmReleaseProvider implements InterconnectUseRelease {
  constructor(private readonly teardown: ContainerSwarmTeardownService) {}

  async releaseServer(itemId: string): Promise<void> {
    await this.teardown.leaveForTeardown(itemId);
  }
}
