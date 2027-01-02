import { Injectable } from '@nestjs/common';

import type { InterconnectChangeDto } from '../../dto/interconnect-networks.dto';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectChangesRepository } from '../../repositories/interconnect-changes.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { toChangeDto } from '../../utils/interconnect-dto.utils';
import { InterconnectAccessService } from '../interconnect-access.service';

/** What was changed in a network, and by whom. */
@Injectable()
export class InterconnectHistoryService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly changesRepository: InterconnectChangesRepository,
  ) {}

  async listHistory(
    networkId: string,
    options: InterconnectAccessOptions,
    limit = 50,
  ): Promise<InterconnectChangeDto[]> {
    const network = await this.access.network(networkId, options);

    return (await this.changesRepository.listRecentByNetworkId(network.id, limit)).map(toChangeDto);
  }

  async record(
    network: InterconnectNetworkEntity,
    options: InterconnectAccessOptions,
    kind: string,
    details: Record<string, unknown>,
    memberId: string | null = null,
  ): Promise<void> {
    await this.changesRepository.create({
      networkId: network.id,
      memberId,
      kind,
      details,
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
      status: 'applied',
    });
  }
}
