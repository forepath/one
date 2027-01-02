import { NOTICES, type NoticesApi, type ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import {
  INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
  INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE,
} from '../../constants/interconnect-notices.constants';
import { INTERCONNECT_MODULE_KEY } from '../../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { InterconnectReconcileOutcome } from '../../types/interconnect-reconcile.types';
import { conflictMessage } from '../../utils/interconnect-errors.utils';

import { InterconnectHostService } from './interconnect-host.service';
import { InterconnectMemberStatusService } from './interconnect-member-status.service';
import { InterconnectQueueService } from './interconnect-queue.service';

/** Programs that the links need on a server, and its public key. */
@Injectable()
export class InterconnectToolingService {
  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly host: InterconnectHostService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
    private readonly queue: InterconnectQueueService,
    private readonly memberStatus: InterconnectMemberStatusService,
  ) {}

  async startToolingInstall(
    item: ServiceRecord,
    members: readonly InterconnectMemberEntity[],
    ownerUserId: string,
  ): Promise<InterconnectReconcileOutcome> {
    if (this.host.toolingFailure(item.id) && !this.host.isToolingBusy(item.id)) {
      await this.memberStatus.setStatuses(members, ['waiting', 'joining'], 'failed', {
        error: 'The Interconnect tooling could not be installed',
        syncStatus: 'failed',
      });

      return 'failed';
    }

    await this.memberStatus.setStatuses(members, ['waiting', 'failed', 'unreachable'], 'joining', { error: null });
    this.ensureTooling(item, ownerUserId);

    return 'joining';
  }

  /** Starts the tooling install in the background (no-op while one runs); the server is reconciled afterwards. */
  ensureTooling(item: ServiceRecord, ownerUserId: string): boolean {
    return this.host.startTooling(item, 'install', {
      onDone: async (result) => {
        await this.summariesRepository.upsert(item.id, item.subscriptionId, {
          toolingInstalled: true,
          publicKey: result?.publicKey ?? null,
          wireguardAvailable: result?.wireguardAvailable ?? true,
          error: null,
          // A (re)installed apply program re-applies the bundle once (an update may change how it is applied).
          appliedHash: null,
        });
        await this.updatePublicKey(item.id, result?.publicKey ?? null);
        this.notifyWireguard(item, result?.wireguardAvailable ?? true);
        this.queue.trigger([item.id], 0);
      },
      onFailure: async (error) => {
        const members = await this.membersRepository.listByItemId(item.id);

        await this.summariesRepository.upsert(item.id, item.subscriptionId, {
          error: 'The Interconnect tooling could not be installed',
        });
        await this.memberStatus.markFailed(members, ownerUserId, conflictMessage(error));
      },
    });
  }

  /** The host's public key changed (install, reinstall): members and the peers' configuration follow. */
  async updatePublicKey(itemId: string, publicKey: string | null): Promise<void> {
    if (!publicKey) return;

    const members = (await this.membersRepository.listByItemId(itemId)).filter(
      (member) => member.publicKey !== publicKey,
    );

    for (const member of members) {
      await this.membersRepository.updateState(member.id, { publicKey });
    }

    if (members.length > 0) {
      this.queue.trigger(await this.queue.itemIdsOfNetworks([...new Set(members.map((member) => member.networkId))]));
    }
  }

  notifyWireguard(item: ServiceRecord, available: boolean): void {
    const notify = this.notices.forModule(INTERCONNECT_MODULE_KEY, {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
    });

    if (!notify) return;

    if (available) {
      notify.resolve?.({
        code: INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
        recovery: INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE,
      });
    } else {
      notify({
        code: INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
        severity: 'warning',
        defaultMessage: {
          en: 'WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN.',
          de: 'WireGuard ist auf diesem Server nicht verfügbar (Kernelmodul). WireGuard-Verbindungen bleiben inaktiv; nutzen Sie GRE oder VXLAN.',
        },
      });
    }
  }
}
