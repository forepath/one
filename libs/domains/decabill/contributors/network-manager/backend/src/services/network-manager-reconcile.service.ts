import type { NetworkHostState } from '@decabill/network-manager-api';
import {
  EVENTS,
  type EventsApi,
  type ServiceRecord,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { OPEN_CHANGE_GRACE_MS } from '../constants/network-changes.constants';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';

import { NetworkManagerHostService } from './network-manager-host.service';

/** Brings the recorded changes in line with what the server has done by itself. */
@Injectable()
export class NetworkManagerReconcileService {
  private readonly logger = new Logger(NetworkManagerReconcileService.name);

  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    private readonly host: NetworkManagerHostService,
    private readonly changesRepository: NetworkManagerChangesRepository,
  ) {}

  /**
   * Brings the change history in line with the host markers (runs from the overview, before a change and in the collect
   * job, possibly concurrently: every transition is conditional and only the call that made it publishes):
   * - `.pending` changes whose rollback timer is gone (a reboot, a timer that never ran) are rolled back now,
   * - open changes (`rollback_pending`, or `pending` for longer than a change can take, e.g. the API restarted between
   *   apply and confirmation) take the outcome of their marker: rolled back, confirmed, or unknown (no marker),
   * - markers of recorded changes are removed.
   * Returns the ids still pending on the host (their rollback timer is running).
   */
  async reconcilePendingChanges(item: ServiceRecord, state: NetworkHostState): Promise<string[]> {
    const recovered = state.pendingChangeIds.length > 0 ? await this.host.recoverStaleChanges(item) : [];
    const pending = state.pendingChangeIds.filter((id) => !recovered.includes(id));
    const rolledBack = new Set([...state.rolledBackChangeIds, ...recovered]);
    const confirmed = new Set(state.confirmedChangeIds);
    const open = await this.changesRepository.listOpenByItemId(item.id, new Date(Date.now() - OPEN_CHANGE_GRACE_MS));
    const openIds = new Set(open.map((change) => change.id));
    // Recovered or rolled back changes of recent `pending` rows (another replica's change failed) are recorded too.
    const extra = await this.changesRepository.listByIdsAndItemId(
      [...rolledBack].filter((id) => !openIds.has(id)),
      item.id,
    );

    for (const change of [
      ...open,
      ...extra.filter(
        (row) => rolledBack.has(row.id) && (row.status === 'pending' || row.status === 'rollback_pending'),
      ),
    ]) {
      if (rolledBack.has(change.id)) {
        if (await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'rolled_back')) {
          await this.publishRolledBack(item, change.subscriptionId, change.id, change.kind);
        }
      } else if (confirmed.has(change.id)) {
        await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'applied', {
          confirmedAt: new Date(),
        });
      } else if (!pending.includes(change.id) && openIds.has(change.id)) {
        await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'failed', {
          error: 'Outcome unknown',
        });
      }
    }

    // Markers of recorded changes go (recent `pending` rows keep theirs: their own request records the outcome).
    const markerIds = [...rolledBack, ...confirmed];
    const rows = await this.changesRepository.listByIdsAndItemId(markerIds, item.id);
    const cutoff = Date.now() - OPEN_CHANGE_GRACE_MS;
    const removable = markerIds.filter((id) => {
      const row = rows.find((candidate) => candidate.id === id);

      return !row || row.status !== 'pending' || row.createdAt.getTime() < cutoff;
    });

    await this.host.cleanupMarkers(item, removable);

    return pending;
  }

  private async publishRolledBack(
    item: ServiceRecord,
    subscriptionId: string,
    changeId: string,
    kind: string,
  ): Promise<void> {
    try {
      const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

      this.events.publish(
        'network_change.rolled_back',
        { subscriptionId, itemId: item.id, changeId, kind },
        subscription.userId,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `network_change.rolled_back not published: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
