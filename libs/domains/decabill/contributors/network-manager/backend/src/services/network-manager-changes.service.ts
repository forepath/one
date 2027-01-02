import type { NetworkHostState, NetworkManagerChangeStatus } from '@decabill/network-manager-api';
import { ConflictException, Injectable } from '@nestjs/common';

import { NETWORK_TOOLING_MISSING_CODE } from '../constants/network-manager.constants';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import type {
  NetworkAccessOptions,
  NetworkChangeOutcome,
  NetworkHostChangeOutcome,
  NetworkTarget,
  PlannedChange,
} from '../types/network-manager.types';
import { changeRunning } from '../utils/network-errors.utils';
import { resolveNetworkManagerConfig } from '../utils/network-manager-config.utils';

import { NetworkManagerAccessService } from './network-manager-access.service';
import { NetworkManagerHostService } from './network-manager-host.service';
import { NetworkManagerReconcileService } from './network-manager-reconcile.service';

/** Longest time between recording a change and its outcome; older open changes lost their process. */
const RUNNING_CHANGE_MS = 5 * 60_000;
/** An unconfirmed change is rolled back by the server within ten minutes at most. */
const PENDING_ROLLBACK_MS = 15 * 60_000;

/** The pipeline of every change: one at a time per server, recorded, confirmed or rolled back. */
@Injectable()
export class NetworkManagerChangesService {
  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly host: NetworkManagerHostService,
    private readonly reconcile: NetworkManagerReconcileService,
    private readonly changesRepository: NetworkManagerChangesRepository,
  ) {}

  /** One change through the regular pipeline; `internal` skips the checks of the requesting user. */
  async change(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
    access: 'write' | 'internal' = 'write',
  ): Promise<NetworkChangeOutcome> {
    return await this.runChange(subscriptionId, itemId, options, build, () =>
      this.access.getTarget(subscriptionId, itemId, options, access),
    );
  }

  async withChange(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
  ): Promise<NetworkChangeResultDto> {
    const result = await this.runChange(subscriptionId, itemId, options, build, () =>
      this.access.resolveWriteTarget(subscriptionId, itemId, options),
    );

    return { changeId: result.changeId ?? '', status: result.status };
  }

  /**
   * Runs `work` while no change can run on the server, and refuses it while one does (also on another API replica: its
   * change is recorded before the server is touched) or the server still rolls one back.
   */
  async whileIdle<T>(itemId: string, work: () => Promise<T>): Promise<T> {
    if (!this.host.tryBeginChange(itemId)) throw changeRunning();

    try {
      const recent = await this.changesRepository.listRecentByItemId(itemId, 5);
      const openFor: Partial<Record<NetworkManagerChangeStatus, number>> = {
        pending: RUNNING_CHANGE_MS,
        rollback_pending: PENDING_ROLLBACK_MS,
      };

      if (recent.some(({ status, createdAt }) => Date.now() - createdAt.getTime() < (openFor[status] ?? 0))) {
        throw changeRunning();
      }

      return await work();
    } finally {
      this.host.endChange(itemId);
    }
  }

  /**
   * The change pipeline: target, per-item busy lock, detection, tooling check, pending reconciliation, plan, change row,
   * host change (commit-confirm, direct or local only), status transition, `onApplied`, events and audit. A `noop` plan
   * ends before the change row (changeId null).
   */
  async runChange(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
    resolve: () => Promise<NetworkTarget>,
  ): Promise<NetworkChangeOutcome> {
    const target = await resolve();

    if (!this.host.tryBeginChange(itemId)) {
      throw changeRunning();
    }

    try {
      let state: NetworkHostState;

      try {
        state = await this.host.detect(target.item);
      } catch {
        throw new ConflictException('The server could not be reached');
      }

      if (!state.toolingInstalled) {
        throw new ConflictException({
          message: 'The network tooling is not installed',
          code: NETWORK_TOOLING_MISSING_CODE,
        });
      }

      if (state.pendingChangeIds.length > 0) {
        const stillPending = await this.reconcile.reconcilePendingChanges(target.item, state);

        if (stillPending.length > 0) {
          throw changeRunning('A previous change is still waiting for its rollback; try again shortly');
        }
      }

      const plan = await build(target, state);

      if (plan.noop) {
        return { changeId: null, status: 'applied' };
      }

      const config = resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues);
      const change = await this.changesRepository.create({
        subscriptionId,
        itemId,
        kind: plan.kind,
        details: plan.details,
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      });
      let outcome: NetworkHostChangeOutcome;
      let error: string | undefined;

      if (plan.localOnly) {
        outcome = 'applied';
      } else if (plan.direct) {
        ({ outcome, error } = await this.host.applyDirect(target.item, {
          files: plan.files,
          apply: plan.apply,
          ...(plan.sensitive ? { sensitive: true } : {}),
        }));
      } else {
        ({ outcome, error } = await this.host.applyWithConfirmation(target.item, {
          changeId: change.id,
          rollbackSeconds: config.rollbackSeconds,
          files: plan.files,
          apply: plan.apply,
          rollback: plan.rollback,
          ...(plan.sensitive ? { sensitive: true } : {}),
        }));
      }

      // Conditional transitions: a concurrent reconciliation may already have recorded the outcome.
      if (outcome === 'applied') {
        if (
          await this.changesRepository.transitionStatus(change.id, ['pending'], 'applied', { confirmedAt: new Date() })
        ) {
          await plan.onApplied?.();
          this.access.publishToOwner(target, 'network_change.applied', { changeId: change.id, kind: plan.kind });
        }
      } else {
        const status = outcome === 'busy' ? 'failed' : outcome;

        if (
          (await this.changesRepository.transitionStatus(change.id, ['pending'], status, { error: error ?? null })) &&
          status === 'rolled_back'
        ) {
          this.access.publishToOwner(target, 'network_change.rolled_back', { changeId: change.id, kind: plan.kind });
        }
      }

      await this.access.recordAction(target, options, { ...plan.audit, changeId: change.id, status: outcome });

      if (outcome === 'busy') {
        throw changeRunning(error);
      }

      if (outcome === 'failed') {
        throw new ConflictException(error ?? 'The change could not be applied on the server');
      }

      return { changeId: change.id, status: outcome };
    } finally {
      this.host.endChange(itemId);
    }
  }
}
