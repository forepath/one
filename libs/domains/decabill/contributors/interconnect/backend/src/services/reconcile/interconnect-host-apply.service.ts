import { NETWORK_MANAGER_API, type NetworkManagerApi, type NetworkManagerTarget } from '@decabill/network-manager-api';
import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable } from '@nestjs/common';

import { INTERCONNECT_APPLY_COMMAND } from '../../constants/host/interconnect-scripts.constants';
import { INTERCONNECT_NM_OWNER_MODULE } from '../../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectSummaryEntity } from '../../entities/interconnect-summary.entity';
import { InterconnectChangesRepository } from '../../repositories/interconnect-changes.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type {
  DesiredHost,
  InterconnectReconcileOptions,
  InterconnectReconcileOutcome,
} from '../../types/interconnect-reconcile.types';
import { buildInterconnectChangeFiles } from '../../utils/host/interconnect-change-files.utils';
import { conflictMessage } from '../../utils/interconnect-errors.utils';
import { hostBundleHash, planOwnedRows } from '../../utils/interconnect-owned-rows.utils';

import { InterconnectHostService } from './interconnect-host.service';
import { InterconnectMemberStatusService } from './interconnect-member-status.service';
import { InterconnectQueueService } from './interconnect-queue.service';
import { InterconnectSecretDeliveryService } from './interconnect-secret-delivery.service';

/** Brings the desired state to a server with one confirmed change of Network. */
@Injectable()
export class InterconnectHostApplyService {
  constructor(
    private readonly changesRepository: InterconnectChangesRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    private readonly host: InterconnectHostService,
    private readonly queue: InterconnectQueueService,
    private readonly secretDelivery: InterconnectSecretDeliveryService,
    private readonly memberStatus: InterconnectMemberStatusService,
  ) {}

  async apply(
    item: ServiceRecord,
    ownerUserId: string,
    localMembers: readonly InterconnectMemberEntity[],
    summary: InterconnectSummaryEntity,
    desired: DesiredHost,
    options: InterconnectReconcileOptions,
  ): Promise<InterconnectReconcileOutcome> {
    const target: NetworkManagerTarget = { subscriptionId: item.subscriptionId, itemId: item.id };
    const { state } = desired;

    // Dynamic routing: FRR on demand (minutes; this runs in the background).
    if (desired.needsFrr) {
      const frr = await this.host.installFrr(item).catch(() => 'unavailable' as const);

      await this.summariesRepository.upsert(item.id, item.subscriptionId, {
        frrInstalled: frr === 'ready',
        frrForeign: frr === 'foreign',
      });

      // The desired state was computed without FRR (not installed yet): reconcile again with it instead of applying
      // the stale bundle (its hash would then hide the missing FRR configuration).
      if (frr === 'ready') {
        this.queue.trigger([item.id]);

        return 'waiting';
      }
    }

    const secrets = await this.secretDelivery.transitSecrets(state, desired.links, desired.members, localMembers);
    const owned = await this.networkManager.listOwned(target, INTERCONNECT_NM_OWNER_MODULE);
    const ownedPlan = planOwnedRows(state, owned);
    const hash = hostBundleHash(state, ownedPlan.desiredKeys);
    const hasSecrets = Object.keys(secrets.psks).length > 0 || Object.keys(secrets.bgpPasswords).length > 0;

    if (hash === summary.appliedHash && !hasSecrets && ownedPlan.empty) {
      await this.memberStatus.markActive(localMembers, ownerUserId);

      return 'in_sync';
    }

    const files = buildInterconnectChangeFiles(state, secrets);
    const changes = await Promise.all(
      localMembers.map((member) =>
        this.changesRepository.create({
          networkId: member.networkId,
          memberId: member.id,
          kind: 'host.sync',
          details: {
            itemId: item.id,
            links: state.links.filter((link) => link.networkId === member.networkId).length,
            openings: state.openings.length,
            rotatedKeys: Object.keys(secrets.psks).length,
          },
          actorUserId: options.actorUserId ?? null,
          asAdmin: !!options.asAdmin,
        }),
      ),
    );
    const finish = async (
      status: 'applied' | 'failed' | 'rolled_back',
      nmChangeId: string | null,
      error?: string,
    ): Promise<void> => {
      for (const change of changes) {
        await this.changesRepository.transitionStatus(change.id, ['pending'], status, {
          nmChangeId,
          ...(error ? { error } : {}),
        });
      }
    };

    try {
      const result = await this.networkManager.applyOwnedChange(
        target,
        { module: INTERCONNECT_NM_OWNER_MODULE, ref: 'host' },
        {
          kind: 'interconnect.host.sync',
          details: { links: state.links.length, networks: state.policy.length },
          addRules: ownedPlan.addRules,
          removeRuleRefs: ownedPlan.removeRuleRefs,
          addEntries: ownedPlan.addEntries,
          removeEntryRefs: ownedPlan.removeEntryRefs,
          files,
          apply: INTERCONNECT_APPLY_COMMAND,
          rollback: INTERCONNECT_APPLY_COMMAND,
          sensitive: hasSecrets,
          ...(options.actorUserId ? { actorUserId: options.actorUserId } : {}),
          ...(options.asAdmin ? { asAdmin: true } : {}),
        },
      );

      if (result.status !== 'applied') {
        await finish('rolled_back', result.changeId, 'The change was rolled back on the server');
        await this.memberStatus.markFailed(localMembers, ownerUserId, 'The change was rolled back on the server');

        return 'failed';
      }

      await finish('applied', result.changeId);
      await this.summariesRepository.upsert(item.id, item.subscriptionId, {
        // Without memberships the host is clean: nothing left to keep in sync.
        appliedHash: localMembers.length > 0 ? hash : null,
        lastReconciledAt: new Date(),
        error: null,
      });
      await this.secretDelivery.confirmSecrets(secrets, desired.links, localMembers);
      await this.memberStatus.markActive(localMembers, ownerUserId);

      return 'applied';
    } catch (error: unknown) {
      const message = conflictMessage(error);
      const busy = error instanceof ConflictException && /in progress|waiting for its rollback/i.test(message);

      await finish('failed', null, message);

      if (busy) {
        await this.memberStatus.markSync(localMembers, 'pending', null);

        return 'busy';
      }

      await this.summariesRepository.upsert(item.id, item.subscriptionId, { error: message.slice(0, 300) });
      await this.memberStatus.markFailed(localMembers, ownerUserId, message);

      return 'failed';
    }
  }
}
