import {
  type ServiceRecord,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import { findInterconnectRow } from '../../utils/interconnect-config.utils';
import { InterconnectHostService } from '../reconcile/interconnect-host.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';
import { InterconnectToolingService } from '../reconcile/interconnect-tooling.service';

import { InterconnectLinkHealthService } from './interconnect-link-health.service';
import { InterconnectSamplesService } from './interconnect-samples.service';

/**
 * Collect job (and the tab's refresh): link health per server (WireGuard handshakes, interface state, counters), host
 * facts (tooling, public key, WireGuard availability, FRR), drift detection (missing links force a host change), link
 * up / down events and notices, metric samples (30 days like script add-ons), invitation expiry and history retention.
 */
@Injectable()
export class InterconnectCollectService {
  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly host: InterconnectHostService,
    private readonly queue: InterconnectQueueService,
    private readonly tooling: InterconnectToolingService,
    private readonly linkHealth: InterconnectLinkHealthService,
    private readonly samples: InterconnectSamplesService,
  ) {}

  /** Live state of one server (throws when the server cannot be reached). */
  async collectItem(item: ServiceRecord): Promise<void> {
    if (!findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(item.subscriptionId))) {
      return;
    }

    const detect = await this.host.detect(item);
    const now = new Date();
    const summary = await this.summariesRepository.findByItemId(item.id);
    const members = await this.membersRepository.listByItemId(item.id);
    const localIds = new Set(members.map((member) => member.id));
    const links = await this.linksRepository.listByMemberIds([...localIds]);
    const peers = new Map(
      (await this.membersRepository.listByIds(links.flatMap((link) => [link.memberAId, link.memberBId]))).map(
        (member) => [member.id, member],
      ),
    );
    const missing = links.some((link) => {
      const peer = peers.get(localIds.has(link.memberAId) ? link.memberBId : link.memberAId);

      return peer?.status === 'active' && !detect.links.some((entry) => entry.name === link.interfaceName);
    });
    const drift = summary?.toolingInstalled && links.length > 0 && (!detect.configured || missing);

    await this.summariesRepository.upsert(item.id, item.subscriptionId, {
      toolingInstalled: detect.toolingInstalled,
      ...(detect.publicKey ? { publicKey: detect.publicKey } : {}),
      wireguardAvailable: detect.wireguardAvailable,
      frrInstalled: detect.frr.installed,
      frrForeign: detect.frr.foreign,
      lastCollectedAt: now,
      ...(drift ? { appliedHash: null } : {}),
    });

    if (detect.publicKey && detect.publicKey !== summary?.publicKey) {
      await this.tooling.updatePublicKey(item.id, detect.publicKey);
    }

    if (summary && summary.wireguardAvailable !== detect.wireguardAvailable) {
      this.tooling.notifyWireguard(item, detect.wireguardAvailable);
    }

    // Changes that alter the desired host state (tooling, FRR, WireGuard availability) reconcile right away.
    const stateChanged =
      (!summary?.toolingInstalled && detect.toolingInstalled) ||
      (!!summary && summary.frrInstalled !== detect.frr.installed) ||
      (!!summary && summary.frrForeign !== detect.frr.foreign) ||
      (!!summary && summary.wireguardAvailable !== detect.wireguardAvailable);

    if (drift || stateChanged) this.queue.trigger([item.id]);

    await this.linkHealth.updateLinkHealth(item, links, localIds, peers, detect, now);
    await this.samples.storeSamples(item, links, detect, now);
  }
}
