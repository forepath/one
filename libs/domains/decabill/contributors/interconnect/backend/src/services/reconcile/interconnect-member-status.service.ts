import { NOTICES, type NoticesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { JOINABLE } from '../../constants/interconnect-model.constants';
import {
  INTERCONNECT_NOTICE_JOIN_FAILED,
  INTERCONNECT_RECOVERY_JOINED,
} from '../../constants/interconnect-notices.constants';
import { INTERCONNECT_MODULE_KEY } from '../../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import type { InterconnectMemberStatus } from '../../types/interconnect-model.types';
import { InterconnectEventsService } from '../interconnect-events.service';

/** State of the members of a server, and who hears about it. */
@Injectable()
export class InterconnectMemberStatusService {
  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly events: InterconnectEventsService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
  ) {}

  async setStatuses(
    members: readonly InterconnectMemberEntity[],
    from: readonly InterconnectMemberStatus[],
    status: InterconnectMemberStatus,
    extra: { error?: string | null; syncStatus?: 'in_sync' | 'pending' | 'failed' },
  ): Promise<void> {
    for (const member of members) {
      await this.membersRepository.transitionStatus(member.id, from, status, extra);
    }
  }

  async markSync(
    members: readonly InterconnectMemberEntity[],
    syncStatus: 'pending' | 'failed',
    error: string | null,
  ): Promise<void> {
    for (const member of members) {
      await this.membersRepository.updateState(member.id, { syncStatus, ...(error !== null ? { error } : {}) });
    }
  }

  async markActive(members: readonly InterconnectMemberEntity[], ownerUserId: string): Promise<void> {
    const now = new Date();

    for (const member of members) {
      const joined = await this.membersRepository.transitionStatus(member.id, JOINABLE, 'active', {
        error: null,
        syncStatus: 'in_sync',
      });

      await this.membersRepository.updateState(member.id, { syncStatus: 'in_sync', error: null, lastSyncedAt: now });

      if (joined && member.status !== 'unreachable') {
        this.events.memberJoined(ownerUserId, {
          networkId: member.networkId,
          memberId: member.id,
          kind: 'server',
          subscriptionId: member.subscriptionId,
          itemId: member.itemId,
        });
      }

      if (joined) {
        this.notices
          .forModule(INTERCONNECT_MODULE_KEY, {
            subscriptionId: member.subscriptionId ?? undefined,
            itemId: member.itemId ?? undefined,
          })
          .resolve?.({ code: INTERCONNECT_NOTICE_JOIN_FAILED, recovery: INTERCONNECT_RECOVERY_JOINED });
      }
    }
  }

  async markFailed(members: readonly InterconnectMemberEntity[], ownerUserId: string, error: string): Promise<void> {
    const message = error.slice(0, 300);

    for (const member of members) {
      const failed = await this.membersRepository.transitionStatus(member.id, ['waiting', 'joining'], 'failed', {
        error: message,
        syncStatus: 'failed',
      });

      if (!failed) await this.membersRepository.updateState(member.id, { syncStatus: 'failed', error: message });

      if (failed) {
        this.events.memberFailed(ownerUserId, {
          networkId: member.networkId,
          memberId: member.id,
          kind: 'server',
          subscriptionId: member.subscriptionId,
          itemId: member.itemId,
          errorMessage: 'The server could not join the network',
        });
        this.notices.forModule(INTERCONNECT_MODULE_KEY, {
          subscriptionId: member.subscriptionId ?? undefined,
          itemId: member.itemId ?? undefined,
        })({
          code: INTERCONNECT_NOTICE_JOIN_FAILED,
          severity: 'danger',
          params: { networkId: member.networkId, memberId: member.id },
          defaultMessage: {
            en: 'The server could not join its Interconnect network.',
            de: 'Der Server konnte seinem Interconnect-Netzwerk nicht beitreten.',
          },
        });
      }
    }
  }
}
