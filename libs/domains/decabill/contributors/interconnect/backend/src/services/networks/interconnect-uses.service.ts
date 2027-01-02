import { ConflictException, Injectable } from '@nestjs/common';

import { INTERCONNECT_IN_USE_CODE } from '../../constants/interconnect-codes.constants';
import type { InterconnectNetworkUseDto } from '../../dto/interconnect-policy.dto';
import { InterconnectNetworkUsesRepository } from '../../repositories/interconnect-network-uses.repository';

/** Other add-ons that run something over a network. It stays as long as they use it. */
@Injectable()
export class InterconnectUsesService {
  constructor(private readonly usesRepository: InterconnectNetworkUsesRepository) {}

  async listUses(networkId: string): Promise<InterconnectNetworkUseDto[]> {
    return ((await this.usesRepository.listByNetworkIds([networkId])) ?? []).map((use) => ({
      module: use.moduleKey,
      label: use.label,
      memberIds: use.memberIds,
      ports: use.ports.map(
        (port) =>
          `${port.portFrom === port.portTo ? port.portFrom : `${port.portFrom}-${port.portTo}`}/${port.protocol}`,
      ),
    }));
  }

  /** Refuses deleting a network, or removing a member, that another add-on uses. */
  async assertNotInUse(networkId: string, memberId?: string): Promise<void> {
    const use = (await this.listUses(networkId)).find((entry) => !memberId || entry.memberIds.includes(memberId));

    if (use) {
      throw new ConflictException({
        message: `${memberId ? 'The server' : 'The network'} is used by ${use.label}`,
        code: INTERCONNECT_IN_USE_CODE,
        usedBy: use.label,
      });
    }
  }
}
