import { SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { UnderlayEndpointInfo } from '../../types/interconnect-topology.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { privateUnderlays, snapshotIpv4 } from '../../utils/interconnect-links.utils';
import { chooseUnderlay, isPinActive } from '../../utils/interconnect-underlay.utils';
import { interconnectWarning } from '../../utils/interconnect-warnings.utils';

/** Which addresses of two servers a link connects. */
@Injectable()
export class InterconnectUnderlayService {
  constructor(
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SERVICES) private readonly services: ServicesApi,
  ) {}

  /** Underlay inputs of server members (cached host state, else the provider's public IP) and external endpoints. */
  async endpointInfos(members: readonly InterconnectMemberEntity[]): Promise<Map<string, UnderlayEndpointInfo>> {
    const itemIds = [...new Set(members.map((member) => member.itemId).filter((id): id is string => !!id))];
    const summaries = new Map(
      (await this.summariesRepository.listByItemIds(itemIds)).map((summary) => [summary.itemId, summary]),
    );
    const result = new Map<string, UnderlayEndpointInfo>();

    for (const member of members) {
      if (member.kind === 'external') {
        result.set(member.id, { kind: 'external', endpointHost: member.endpointHost });
        continue;
      }

      const summary = member.itemId ? summaries.get(member.itemId) : undefined;
      let publicIpv4 = summary?.publicIpv4 ?? null;

      if (!publicIpv4 && member.itemId && member.subscriptionId) {
        const item = await this.services.findByIdAndSubscriptionId(member.itemId, member.subscriptionId);

        publicIpv4 = snapshotIpv4(item?.serverInfoSnapshot);
      }

      result.set(member.id, {
        kind: 'server',
        publicIpv4,
        publicIpv6: summary?.publicIpv6 ?? null,
        privateNetworks: privateUnderlays(summary),
      });
    }

    return result;
  }

  /**
   * Stale endpoint pins of links (the pinned address is no longer detected on the server: the link uses the automatic
   * choice until the pin is changed or the address is back).
   */
  async stalePinWarnings(
    links: readonly InterconnectLinkEntity[],
    members: readonly InterconnectMemberEntity[],
  ): Promise<InterconnectWarning[]> {
    const pinned = links.filter((link) => link.endpointPinA || link.endpointPinB);

    if (pinned.length === 0) return [];

    const byId = new Map(members.map((member) => [member.id, member]));
    const ends = pinned
      .flatMap((link) => [byId.get(link.memberAId), byId.get(link.memberBId)])
      .filter((member): member is InterconnectMemberEntity => !!member);
    const endpoints = await this.endpointInfos([...new Map(ends.map((member) => [member.id, member])).values()]);
    const warnings: InterconnectWarning[] = [];

    for (const link of pinned) {
      for (const [pin, memberId] of [
        [link.endpointPinA, link.memberAId],
        [link.endpointPinB, link.memberBId],
      ] as const) {
        const info = endpoints.get(memberId);

        // Only ends this viewer knows (the other customer's end of a peering link is not in `members`).
        if (!pin || !info || info.kind !== 'server') continue;

        if (!isPinActive(info, pin)) {
          warnings.push(interconnectWarning('INTERCONNECT_ENDPOINT_PIN_STALE', { linkId: link.id, address: pin }));
        }
      }
    }

    return warnings;
  }

  applyUnderlay(
    link: InterconnectLinkEntity,
    a: InterconnectMemberEntity,
    b: InterconnectMemberEntity,
    endpoints: ReadonlyMap<string, UnderlayEndpointInfo>,
    forced?: InterconnectLinkEntity['underlay'],
  ): void {
    const infoA = endpoints.get(a.id) ?? { kind: a.kind };
    const infoB = endpoints.get(b.id) ?? { kind: b.kind };
    const pins = { a: link.endpointPinA ?? null, b: link.endpointPinB ?? null };

    // Pinned endpoints override the underlay pin; stale pins (address gone) fall back to the automatic choice.
    if (isPinActive(infoA, pins.a) || isPinActive(infoB, pins.b)) {
      const pinned = chooseUnderlay(infoA, infoB, { pins });

      // Unreachable now (e.g. the other end left the private network): keep the current endpoints.
      if (!pinned) return;

      link.underlay = pinned.underlay;
      link.endpointA = pinned.endpointA;
      link.endpointB = pinned.endpointB;

      return;
    }

    const choice =
      forced === 'public'
        ? chooseUnderlay(infoA, infoB, { preferPrivate: false })
        : chooseUnderlay(infoA, infoB, { preferPrivate: true });

    if (!choice) return;

    if (forced === 'private' && choice.underlay !== 'private') return;

    link.underlay = choice.underlay;
    link.endpointA = choice.endpointA;
    link.endpointB = choice.endpointB;
  }
}
