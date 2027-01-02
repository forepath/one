import { Injectable } from '@nestjs/common';

import type { InterconnectPolicyDto, InterconnectPolicyReplaceDto } from '../../dto/interconnect-policy.dto';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPolicyRulesRepository } from '../../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { toPolicyRuleDto } from '../../utils/interconnect-dto.utils';
import { unwrap } from '../../utils/interconnect-errors.utils';
import { normalizePolicyRules } from '../../utils/validation/interconnect-policy-rules.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectUsesService } from './interconnect-uses.service';

/** Ordered traffic rules of a network. */
@Injectable()
export class InterconnectPolicyService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly queue: InterconnectQueueService,
    private readonly audit: InterconnectAuditService,
    private readonly history: InterconnectHistoryService,
    private readonly uses: InterconnectUsesService,
  ) {}

  async getPolicy(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectPolicyDto> {
    const network = await this.access.network(networkId, options);

    return {
      defaultPolicy: network.defaultPolicy,
      uses: await this.uses.listUses(network.id),
      rules: (await this.policyRulesRepository.listByNetworkId(network.id)).map(toPolicyRuleDto),
    };
  }

  async replacePolicy(
    networkId: string,
    dto: InterconnectPolicyReplaceDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPolicyDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const [members, subnets] = await Promise.all([
      this.membersRepository.listByNetworkId(network.id),
      this.subnetsRepository.listByNetworkId(network.id),
    ]);
    const rules = unwrap(
      normalizePolicyRules(dto.rules, {
        memberIds: new Set(members.map((member) => member.id)),
        subnetIds: new Set(subnets.map((subnet) => subnet.id)),
      }),
    );

    if (dto.defaultPolicy !== undefined && dto.defaultPolicy !== network.defaultPolicy) {
      network.defaultPolicy = dto.defaultPolicy;
      await this.networksRepository.save(network);
    }

    await this.policyRulesRepository.replaceForNetwork(network.id, rules);
    await this.queue.triggerNetwork(network.id);
    await this.history.record(network, options, 'policy.replace', {
      rules: rules.length,
      defaultPolicy: network.defaultPolicy,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'policy',
      action: 'replace',
      resourceId: network.id,
      networkId: network.id,
    });

    return await this.getPolicy(network.id, options);
  }
}
