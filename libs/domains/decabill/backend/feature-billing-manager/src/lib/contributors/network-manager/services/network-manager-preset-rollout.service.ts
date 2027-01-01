import { ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { NETWORK_NOTICE_PRESET_FAILED } from '../constants/network-ips.constants';
import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import { NETWORK_PRESET_PARALLEL_CUSTOMERS } from '../constants/network-presets.constants';
import type { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../entities/network-manager-preset.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetRolloutsRepository } from '../repositories/network-manager-preset-rollouts.repository';
import { NetworkManagerPresetsRepository } from '../repositories/network-manager-presets.repository';

import { isBusy, isIpsBusy, SHARED_SETUP_LIMITS } from './network-manager-ips.service';
import { NetworkManagerPresetApplyService } from './network-manager-preset-apply.service';
import { NetworkManagerService } from './network-manager.service';

/** Renewed with every step (at least every `STEP_MS`); a replica that stopped is replaced after it. */
const LEASE_MS = 5 * 60_000;
/** Longest wait before the loop looks for new work and renews the lease while servers are being changed. */
const STEP_MS = 60_000;
/** Tries (at least a minute apart) that find another change running before the server counts as failed. A change with its
 * rollback takes at most about ten minutes. */
const MAX_BUSY_ROUNDS = 15;

/** Tells a running rollout that there may be new work; `woken` keeps the call until the loop looks again. */
interface RolloutSignal {
  woken: boolean;
  wake: () => void;
}

/**
 * Rolls presets out in the background: the pending servers of one customer one after another, each with its own rollback;
 * a few customers at the same time, the one that waits longest first. So neither a slow server nor a customer who starts
 * the rollout again and again holds up the others. The first failure stops the rollout for the customer of that server.
 * The state is in the database, so the job goes on after a restart.
 */
@Injectable()
export class NetworkManagerPresetRolloutService {
  private readonly logger = new Logger(NetworkManagerPresetRolloutService.name);
  /** Running rollouts of this replica. */
  private readonly active = new Map<string, RolloutSignal>();

  constructor(
    private readonly network: NetworkManagerService,
    private readonly applyService: NetworkManagerPresetApplyService,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly rolloutsRepository: NetworkManagerPresetRolloutsRepository,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  /** Job: picks up running rollouts (also those of a stopped replica) without waiting for them. */
  async resumeTenant(): Promise<void> {
    for (const preset of await this.presetsRepository.findRunning()) this.trigger(preset.id);
  }

  /** Starts or resumes the rollout in the background. */
  async start(presetId: string): Promise<void> {
    await this.presetsRepository.setRolloutState(presetId, 'running');
    this.trigger(presetId);
  }

  trigger(presetId: string): void {
    void this.run(presetId).catch((error: unknown) =>
      this.logger.warn(`Rollout of preset ${presetId} interrupted: ${errorMessage(error)}`),
    );
  }

  async run(presetId: string): Promise<void> {
    const active = this.active.get(presetId);

    if (active) {
      active.woken = true;
      active.wake();

      return;
    }

    const signal: RolloutSignal = { woken: false, wake: () => undefined };

    this.active.set(presetId, signal);

    try {
      const lease = await this.presetsRepository.claimRollout(presetId, LEASE_MS);

      if (lease) await this.rollOut(presetId, lease, signal);
    } finally {
      this.active.delete(presetId);
    }
  }

  private async rollOut(presetId: string, claimed: Date, signal: RolloutSignal): Promise<void> {
    /** Servers being changed, by customer: never two of one customer. */
    const running = new Map<string, Promise<void>>();
    /** Servers that cannot be changed right now (suspended, busy, add-on gone): they stay pending. */
    const skippedUntil = new Map<string, number>();
    let lease: Date | null = claimed;

    try {
      for (;;) {
        signal.woken = false;
        lease = await this.presetsRepository.extendRollout(presetId, lease, LEASE_MS);

        // Another replica goes on: this one only finishes the servers it has begun.
        if (!lease) return;

        // Read again for every step: the preset may be changed or deleted meanwhile.
        const preset = await this.presetsRepository.findById(presetId);

        if (preset?.rolloutState !== 'running') return;

        if (running.size < NETWORK_PRESET_PARALLEL_CUSTOMERS) {
          const next = (await this.nextServers(presetId, running, skippedUntil)).slice(
            0,
            NETWORK_PRESET_PARALLEL_CUSTOMERS - running.size,
          );

          for (const assignment of next) {
            const owner = assignment.ownerUserId;

            running.set(
              owner,
              this.applyOne(assignment, preset)
                .catch((error: unknown) => {
                  this.logger.warn(
                    `Rollout of preset ${presetId} to item ${assignment.itemId} interrupted: ${errorMessage(error)}`,
                  );

                  return false;
                })
                .then((done) => {
                  if (!done) skippedUntil.set(assignment.id, Date.now() + STEP_MS);

                  running.delete(owner);
                }),
            );
          }
        }

        if (running.size === 0) {
          await this.presetsRepository.finishRollout(presetId);

          // Started again while it was ending.
          if (signal.woken) continue;

          return;
        }

        await nextStep(signal, [...running.values()]);
      }
    } finally {
      // The lease is kept until the last server is done, so no other replica changes the same one.
      while (running.size > 0) {
        await nextStep(signal, [...running.values()]);

        if (lease) lease = await this.presetsRepository.extendRollout(presetId, lease, LEASE_MS).catch(() => lease);
      }

      if (lease) await this.presetsRepository.releaseRollout(presetId, lease);
    }
  }

  /** The next server of every customer that has none in work: least recently tried customer first. */
  private async nextServers(
    presetId: string,
    running: ReadonlyMap<string, unknown>,
    skippedUntil: ReadonlyMap<string, number>,
  ): Promise<NetworkManagerPresetAssignmentEntity[]> {
    const next = new Map<string, NetworkManagerPresetAssignmentEntity>();

    for (const assignment of await this.assignmentsRepository.findByPresetIds([presetId])) {
      if (
        assignment.state === 'pending' &&
        !assignment.rolloutHeld &&
        !running.has(assignment.ownerUserId) &&
        !next.has(assignment.ownerUserId) &&
        (skippedUntil.get(assignment.id) ?? 0) <= Date.now() &&
        (assignment.busyAt?.getTime() ?? 0) + STEP_MS <= Date.now()
      ) {
        next.set(assignment.ownerUserId, assignment);
      }
    }

    if (next.size < 2) return [...next.values()];

    const attempted = new Map(
      (await this.rolloutsRepository.findByPresetId(presetId)).map((row) => [
        row.ownerUserId,
        row.attemptedAt?.getTime() ?? 0,
      ]),
    );

    return [...next.values()].sort((a, b) => (attempted.get(a.ownerUserId) ?? 0) - (attempted.get(b.ownerUserId) ?? 0));
  }

  /** False when the server cannot be changed right now. */
  private async applyOne(
    assignment: NetworkManagerPresetAssignmentEntity,
    preset: NetworkManagerPresetEntity,
  ): Promise<boolean> {
    const notify = this.notificationSink?.forModule(NETWORK_MANAGER_MODULE_KEY, {
      subscriptionId: assignment.subscriptionId,
      itemId: assignment.itemId,
    });

    await this.rolloutsRepository.save(preset.id, assignment.ownerUserId, { attemptedAt: new Date() });

    try {
      const target = await this.network.target(assignment.subscriptionId, assignment.itemId, {}, 'internal');

      if (target.item.suspendedAt) return false;

      await this.applyService.apply(
        assignment,
        preset,
        {},
        preset.userId === null ? { limits: SHARED_SETUP_LIMITS } : {},
      );
      await this.rolloutsRepository.save(preset.id, assignment.ownerUserId, { failedAt: null });
      notify?.resolve?.({ code: NETWORK_NOTICE_PRESET_FAILED });

      return true;
    } catch (error: unknown) {
      // Being set up by another process: that run ends by itself (or is taken over), and this try took no time.
      if (error instanceof NotFoundException || error instanceof ForbiddenException || isIpsBusy(error)) return false;

      if (isBusy(error) && assignment.busyRounds + 1 < MAX_BUSY_ROUNDS) {
        await this.assignmentsRepository.update(assignment.id, {
          busyRounds: assignment.busyRounds + 1,
          busyAt: new Date(),
        });

        return false;
      }

      this.logger.warn(`Preset ${preset.id} failed on item ${assignment.itemId}: ${errorMessage(error)}`);
      await this.rolloutsRepository.save(preset.id, assignment.ownerUserId, { failedAt: new Date() });
      // First the others: interrupted in between, the customer's servers still wait instead of going on.
      await this.assignmentsRepository.holdPending(preset.id, assignment.ownerUserId);
      await this.assignmentsRepository.update(assignment.id, { state: 'failed', error: errorMessage(error) });
      notify?.({
        code: NETWORK_NOTICE_PRESET_FAILED,
        severity: 'warning',
        params: { preset: preset.name, presetId: preset.id, kind: preset.kind },
        defaultMessage: {
          en: `The preset ${preset.name} could not be applied. The rollout stopped here.`,
          de: `Die Vorlage ${preset.name} konnte nicht angewendet werden. Die Verteilung wurde hier angehalten.`,
        },
      });

      return true;
    }
  }
}

/** Waits until a server is done, new work is announced, or the lease has to be renewed. */
async function nextStep(signal: RolloutSignal, running: readonly Promise<void>[]): Promise<void> {
  let timer: NodeJS.Timeout | undefined;

  if (!signal.woken) {
    await Promise.race([
      ...running,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, STEP_MS);
        signal.wake = resolve;
      }),
    ]);
    clearTimeout(timer);
  }

  signal.woken = false;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
