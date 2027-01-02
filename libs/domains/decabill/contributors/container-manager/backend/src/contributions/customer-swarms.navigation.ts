import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { SWARM_NAVIGATION_ENTRY_ID, SWARM_NAVIGATION_ICON } from '../constants/container-swarm.constants';
import { ContainerSwarmQueriesService } from '../services/swarms/container-swarm-queries.service';

/** The page with the swarms of a customer. */
@Injectable()
export class CustomerSwarmsNavigation implements AddonNavigationEntryDefinition {
  readonly id = SWARM_NAVIGATION_ENTRY_ID;
  readonly area = 'customer';
  readonly label = 'Swarms';
  readonly icon = SWARM_NAVIGATION_ICON;
  readonly order = 110;

  constructor(private readonly queries: ContainerSwarmQueriesService) {}

  async isVisible(ctx: AddonNavigationVisibilityContext): Promise<boolean> {
    return await this.queries.isVisible(ctx.userId);
  }
}
