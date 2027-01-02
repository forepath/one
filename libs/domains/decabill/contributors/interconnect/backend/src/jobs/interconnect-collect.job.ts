import {
  type ContributorJobContext,
  NODE_EXECUTION,
  type NodeExecutionApi,
  ProvisioningStatus,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { INTERCONNECT_SETTINGS } from '../constants/interconnect.settings';
import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectCollectService } from '../services/links/interconnect-collect.service';
import { InterconnectPeeringEndService } from '../services/peerings/interconnect-peering-end.service';

/** Periodic job: state of the links per server, expired invitations and the history of changes. */
@Injectable()
export class InterconnectCollectJob {
  private readonly logger = new Logger(InterconnectCollectService.name);

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly changesRepository: InterconnectChangesRepository,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(NODE_EXECUTION) private readonly nodes: NodeExecutionApi,
    private readonly peeringEnd: InterconnectPeeringEndService,
    private readonly collect: InterconnectCollectService,
  ) {}

  async run(ctx: ContributorJobContext): Promise<void> {
    const itemIds = await this.membersRepository.listDistinctItemIds();
    const items: ServiceRecord[] = [];

    for (const itemId of itemIds) {
      const member = (await this.membersRepository.listByItemId(itemId))[0];

      if (!member?.subscriptionId) continue;

      const item = await this.services.findByIdAndSubscriptionId(itemId, member.subscriptionId);

      if (
        item &&
        item.provisioningStatus === ProvisioningStatus.ACTIVE &&
        !item.suspendedAt &&
        item.providerReference?.trim() &&
        (await this.nodes.canExecute(item))
      ) {
        items.push(item);
      }
    }

    let next = 0;

    await Promise.all(
      Array.from(
        { length: Math.max(1, Math.min(INTERCONNECT_SETTINGS.values.collectConcurrency, items.length)) },
        async () => {
          while (next < items.length) {
            const item = items[next];

            next += 1;

            try {
              await this.collect.collectItem(item);
            } catch (error: unknown) {
              this.logger.warn(`Interconnect collection of item ${item.id} failed: ${(error as Error).message}`);
            }
          }
        },
      ),
    );

    await this.peeringEnd.expirePending(ctx.now);
    await this.changesRepository.deleteFinishedOlderThan(
      new Date(ctx.now.getTime() - INTERCONNECT_SETTINGS.values.changeRetentionDays * 86_400_000),
    );
  }
}
