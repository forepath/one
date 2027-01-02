import { Injectable } from '@nestjs/common';

import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import type { HostDesiredState } from '../../types/interconnect-host-state.types';
import type { PskDelivery } from '../../types/interconnect-reconcile.types';
import { interconnectWarning } from '../../utils/interconnect-warnings.utils';

import { InterconnectQueueService } from './interconnect-queue.service';
import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

/** Takes pre-shared keys and BGP passwords to the servers. They are never stored. */
@Injectable()
export class InterconnectSecretDeliveryService {
  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly queue: InterconnectQueueService,
  ) {}

  /**
   * Pre-shared keys this change relays (ends behind the link's key generation) and BGP passwords waiting for their
   * gateway. A key that is gone while the other end already has its generation starts a new generation for both ends.
   */
  async transitSecrets(
    state: HostDesiredState,
    links: readonly InterconnectLinkEntity[],
    members: readonly InterconnectMemberEntity[],
    localMembers: readonly InterconnectMemberEntity[],
  ): Promise<{ psks: Record<string, string>; bgpPasswords: Record<string, string>; pskLinks: PskDelivery[] }> {
    const localIds = new Set(localMembers.map((member) => member.id));
    const kinds = new Map(members.map((member) => [member.id, member.kind]));
    const byId = new Map(links.map((link) => [link.id, link]));
    const psks: Record<string, string> = {};
    const pskLinks: PskDelivery[] = [];

    for (const hostLink of state.links.filter((entry) => entry.pskEnabled)) {
      const link = byId.get(hostLink.linkId);

      if (!link) continue;

      const side: 'a' | 'b' = localIds.has(link.memberAId) ? 'a' : 'b';
      const applied = side === 'a' ? link.pskAppliedA : link.pskAppliedB;
      const peerApplied = side === 'a' ? link.pskAppliedB : link.pskAppliedA;
      let generation = Math.max(1, link.pskGeneration);

      if (applied >= generation) continue;

      const peerExternal = kinds.get(hostLink.peerMemberId) === 'external';
      let key = this.secrets.psk(link.id, generation, false);

      if (!key && peerExternal) {
        state.warnings.push(interconnectWarning('INTERCONNECT_PSK_LOST', { linkId: link.id }));
        continue;
      }

      if (!key && peerApplied >= generation) {
        generation = await this.linksRepository.bumpPskGeneration(link.id);
      }

      key = key ?? this.secrets.psk(link.id, generation, true);

      if (!key) continue;

      psks[hostLink.interfaceName] = key;
      pskLinks.push({ linkId: link.id, side, generation, peerExternal });
    }

    const bgpPasswords: Record<string, string> = {};

    for (const neighbor of state.frr?.bgpNeighbors ?? []) {
      const password = neighbor.passwordSet ? this.secrets.bgpPassword(neighbor.id) : null;

      if (password) bgpPasswords[neighbor.id] = password;
    }

    return { psks, bgpPasswords, pskLinks };
  }

  /** After a confirmed change: record applied key generations, wake the other ends, drop delivered secrets. */
  async confirmSecrets(
    secrets: { bgpPasswords: Record<string, string>; pskLinks: PskDelivery[] },
    links: readonly InterconnectLinkEntity[],
    localMembers: readonly InterconnectMemberEntity[],
  ): Promise<void> {
    const peerItems = new Set<string>();
    const localIds = new Set(localMembers.map((member) => member.id));

    for (const delivery of secrets.pskLinks) {
      await this.linksRepository.markPskApplied(delivery.linkId, delivery.side, delivery.generation);

      const link = links.find((entry) => entry.id === delivery.linkId);
      const peerApplied = delivery.side === 'a' ? link?.pskAppliedB : link?.pskAppliedA;

      if (delivery.peerExternal || (peerApplied ?? 0) >= delivery.generation) {
        this.secrets.dropPsk(delivery.linkId);
      } else if (link) {
        const peerId = localIds.has(link.memberAId) ? link.memberBId : link.memberAId;
        const peer = await this.membersRepository.findById(peerId);

        if (peer?.itemId) peerItems.add(peer.itemId);
      }
    }

    for (const peerId of Object.keys(secrets.bgpPasswords)) this.secrets.dropBgpPassword(peerId);

    this.queue.trigger(peerItems);
  }
}
