import {
  NOTICES,
  type NoticesApi,
  type ServiceRecord,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  INTERCONNECT_NOTICE_LINK_DOWN,
  INTERCONNECT_RECOVERY_LINKS_UP,
} from '../../constants/interconnect-notices.constants';
import { INTERCONNECT_MODULE_KEY } from '../../constants/interconnect.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import type { InterconnectDetectResult } from '../../types/interconnect-detect.types';
import { linkHealth } from '../../utils/interconnect-detect.utils';
import { InterconnectEventsService } from '../interconnect-events.service';

/** Whether links are up. Reports when one goes down or comes back. */
@Injectable()
export class InterconnectLinkHealthService {
  constructor(
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly networksRepository: InterconnectNetworksRepository,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    private readonly events: InterconnectEventsService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
  ) {}

  async updateLinkHealth(
    item: ServiceRecord,
    links: readonly InterconnectLinkEntity[],
    localIds: ReadonlySet<string>,
    peers: ReadonlyMap<string, InterconnectMemberEntity>,
    detect: InterconnectDetectResult,
    now: Date,
  ): Promise<void> {
    const staleSeconds = INTERCONNECT_SETTINGS.values.handshakeStaleSeconds;
    const nowSeconds = Math.floor(now.getTime() / 1000);
    const owner = (await this.subscriptions.findById(item.subscriptionId))?.userId ?? null;
    const networkOwners = new Map(
      (await this.networksRepository.listByIds([...new Set(links.map((link) => link.networkId))])).map((network) => [
        network.id,
        network.userId,
      ]),
    );
    let anyDown = false;
    let downStateChanged = false;

    for (const link of links) {
      // One end reports the link's health: side A, unless it is an external device.
      const aIsLocal = localIds.has(link.memberAId);
      const aIsExternal = peers.get(link.memberAId)?.kind === 'external';

      if (!(aIsLocal || aIsExternal)) continue;

      const health = linkHealth(link.interfaceName, detect, { nowSeconds, staleSeconds, transport: link.transport });
      const previous = await this.linksRepository.updateHealth(link.id, {
        status: health.status,
        lastCollectedAt: now,
        ...(health.lastHandshakeAt ? { lastHandshakeAt: health.lastHandshakeAt } : {}),
        ...(health.rxBytes !== null ? { rxBytes: health.rxBytes } : {}),
        ...(health.txBytes !== null ? { txBytes: health.txBytes } : {}),
      });

      if (health.status === 'down') anyDown = true;

      // The action center derives "links down" from the stored link status: refresh when it enters or leaves `down`.
      if (previous !== null && previous !== health.status && (previous === 'down' || health.status === 'down')) {
        downStateChanged = true;
      }

      const recipient = networkOwners.get(link.networkId) ?? owner;

      if (!recipient || previous === null || previous === health.status) continue;

      const data = {
        networkId: link.networkId,
        linkId: link.id,
        memberAId: link.memberAId,
        memberBId: link.memberBId,
        interfaceName: link.interfaceName,
        transport: link.transport,
        subscriptionId: item.subscriptionId,
        itemId: item.id,
      };

      if (previous === 'up' && health.status === 'down') {
        this.events.linkDown(recipient, data);
        this.notices.forModule(INTERCONNECT_MODULE_KEY, {
          subscriptionId: item.subscriptionId,
          itemId: item.id,
        })({
          code: INTERCONNECT_NOTICE_LINK_DOWN,
          severity: 'warning',
          params: { linkId: link.id, networkId: link.networkId, interfaceName: link.interfaceName },
          defaultMessage: {
            en: `The Interconnect link ${link.interfaceName} is down.`,
            de: `Die Interconnect-Verbindung ${link.interfaceName} ist unterbrochen.`,
          },
        });
      } else if (health.status === 'up') {
        this.events.linkUp(recipient, data);
      }
    }

    if (!anyDown) {
      this.notices
        .forModule(INTERCONNECT_MODULE_KEY, { subscriptionId: item.subscriptionId, itemId: item.id })
        .resolve?.({ code: INTERCONNECT_NOTICE_LINK_DOWN, recovery: INTERCONNECT_RECOVERY_LINKS_UP });
    }

    if (downStateChanged) this.notices.signalStateChange();
  }
}
