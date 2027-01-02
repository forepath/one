import { SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { NETWORK_MANAGER_MODULE_KEY } from '../../constants/network-manager.constants';
import { NETWORK_PRESET_COOLDOWN_CODE, NETWORK_PRESET_COOLDOWN_MS } from '../../constants/network-presets.constants';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetRolloutsRepository } from '../../repositories/network-manager-preset-rollouts.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import type { NetworkAccessOptions, NetworkTarget } from '../../types/network-manager.types';
import { isUniqueViolation } from '../../utils/network-errors.utils';
import { requireUser } from '../../utils/presets/preset-owners.utils';

/** Which presets and services of them somebody may see and use. */
@Injectable()
export class NetworkManagerPresetAccessService {
  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly rolloutsRepository: NetworkManagerPresetRolloutsRepository,
  ) {}

  /** Own or provided preset (admins: any); 404 for the ones of other customers. */
  async usablePreset(id: string, actor: NetworkAccessOptions): Promise<NetworkManagerPresetEntity> {
    const preset = await this.presetsRepository.findById(id);

    if (!preset || (!actor.asAdmin && preset.userId !== null && preset.userId !== actor.userId)) {
      throw new NotFoundException('Preset not found');
    }

    return preset;
  }

  /** Customers never learn which other services use a provided preset. */
  async visibleAssignments(
    presetIds: readonly string[],
    actor: NetworkAccessOptions,
  ): Promise<NetworkManagerPresetAssignmentEntity[]> {
    const assignments = await this.assignmentsRepository.listByPresetIds(presetIds);

    if (actor.asAdmin || assignments.length === 0) return assignments;

    const own = new Set(
      (await this.services.findLiveProvisionedWithActiveModule(requireUser(actor), NETWORK_MANAGER_MODULE_KEY)).map(
        (item) => item.id,
      ),
    );

    return assignments.filter((assignment) => own.has(assignment.itemId));
  }

  /**
   * After a failure of a provided preset the customer waits before a server is queued again: every try takes one of the
   * few places the customers share. Own presets are rolled out on their own and need no pause.
   */
  async assertNoCooldown(preset: NetworkManagerPresetEntity, actor: NetworkAccessOptions): Promise<void> {
    if (actor.asAdmin || preset.userId !== null) return;

    const failedAt = (await this.rolloutsRepository.findOne(preset.id, requireUser(actor)))?.failedAt;
    const waitMs = failedAt ? failedAt.getTime() + NETWORK_PRESET_COOLDOWN_MS - Date.now() : 0;

    if (waitMs <= 0) return;

    const minutes = Math.ceil(waitMs / 60_000);

    throw new ConflictException({
      message: `The rollout of this preset failed a short time ago: try again in ${minutes} min`,
      code: NETWORK_PRESET_COOLDOWN_CODE,
      retryAfterSeconds: Math.ceil(waitMs / 1000),
    });
  }

  async tryAssign(
    preset: NetworkManagerPresetEntity,
    target: NetworkTarget,
    rolloutHeld: boolean,
  ): Promise<NetworkManagerPresetAssignmentEntity | null> {
    const existing = await this.assignmentsRepository.listByItemId(target.item.id);

    if (
      existing.some(
        (assignment) => assignment.presetId === preset.id || (preset.kind === 'ips' && assignment.kind === 'ips'),
      )
    ) {
      return null;
    }

    try {
      return await this.assignmentsRepository.create({
        presetId: preset.id,
        kind: preset.kind,
        subscriptionId: target.item.subscriptionId,
        itemId: target.item.id,
        ownerUserId: target.ownerUserId,
        rolloutHeld,
      });
    } catch (error: unknown) {
      // Assigned by another request meanwhile.
      if (isUniqueViolation(error)) return null;

      throw error;
    }
  }
}
