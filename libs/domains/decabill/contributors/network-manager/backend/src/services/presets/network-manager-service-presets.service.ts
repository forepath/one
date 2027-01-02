import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { NETWORK_PRESET_ASSIGNED_CODE } from '../../constants/network-presets.constants';
import type { NetworkServicePresetDto, NetworkServicePresetsDto } from '../../dto/network-presets.dto';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import type { NetworkAccessOptions, NetworkTarget } from '../../types/network-manager.types';
import { unwrap } from '../../utils/network-errors.utils';
import { networkServiceName, toServicePresetDto } from '../../utils/presets/preset-dtos.utils';
import { assertSameOwner } from '../../utils/presets/preset-owners.utils';
import { normalizeOverrides } from '../../utils/presets/presets.utils';
import { NetworkManagerIpsConfigService } from '../ips/network-manager-ips-config.service';
import { NetworkManagerIpsPresetsService } from '../ips/network-manager-ips-presets.service';
import { NetworkManagerAccessService } from '../network-manager-access.service';
import { NetworkManagerChangesService } from '../network-manager-changes.service';

import { NetworkManagerPresetAccessService } from './network-manager-preset-access.service';
import { NetworkManagerPresetApplyService } from './network-manager-preset-apply.service';
import { NetworkManagerPresetRolloutService } from './network-manager-preset-rollout.service';

/** The presets of one service. */
@Injectable()
export class NetworkManagerServicePresetsService {
  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly changes: NetworkManagerChangesService,
    private readonly ipsConfig: NetworkManagerIpsConfigService,
    private readonly ipsPresets: NetworkManagerIpsPresetsService,
    private readonly applyService: NetworkManagerPresetApplyService,
    private readonly rollout: NetworkManagerPresetRolloutService,
    private readonly presetAccess: NetworkManagerPresetAccessService,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  async servicePresets(
    subscriptionId: string,
    itemId: string,
    actor: NetworkAccessOptions,
  ): Promise<NetworkServicePresetsDto> {
    const target = await this.access.getTarget(subscriptionId, itemId, actor, 'read');
    const [firewall, ips, assignments] = await Promise.all([
      this.presetsRepository.listUsable('firewall', target.ownerUserId),
      this.presetsRepository.listUsable('ips', target.ownerUserId),
      this.assignmentsRepository.listByItemId(itemId),
    ]);
    const presets = new Map([...firewall, ...ips].map((preset) => [preset.id, preset]));
    const taken = new Set(assignments.map((assignment) => assignment.presetId));
    const hasIps = assignments.some((assignment) => assignment.kind === 'ips');

    return {
      assigned: assignments.flatMap((assignment) => {
        const preset = presets.get(assignment.presetId);

        return preset ? [toServicePresetDto(assignment, preset, networkServiceName(target.item))] : [];
      }),
      available: [...presets.values()]
        .filter((preset) => !taken.has(preset.id) && !(hasIps && preset.kind === 'ips'))
        .map((preset) => ({
          id: preset.id,
          kind: preset.kind,
          name: preset.name,
          description: preset.description,
          provided: preset.userId === null,
        })),
    };
  }

  /** Firewall rules are applied with the request; IDS / IPS may have to be installed first and runs in the background. */
  async assignToService(
    subscriptionId: string,
    itemId: string,
    presetId: string,
    actor: NetworkAccessOptions,
  ): Promise<NetworkServicePresetDto> {
    const target = await this.access.getTarget(subscriptionId, itemId, actor, 'write');
    const preset = await this.presetAccess.usablePreset(presetId, actor);

    assertSameOwner(preset, target);

    await this.presetAccess.assertNoCooldown(preset, actor);

    // Firewall rules are applied here: a rollout that runs already must not take the service as well.
    const assignment = await this.presetAccess.tryAssign(preset, target, preset.kind === 'firewall');

    if (!assignment) {
      throw new ConflictException({
        message: 'The service has this preset or another IDS / IPS preset already',
        code: NETWORK_PRESET_ASSIGNED_CODE,
      });
    }

    if (preset.kind === 'ips') {
      await this.rollout.start(preset.id);
    } else {
      try {
        await this.applyService.apply(assignment, preset, actor);
      } catch (error: unknown) {
        // Nothing of the preset is on the server: the request failed as a whole.
        await this.assignmentsRepository.delete(assignment.id);

        throw error;
      }
    }

    return await this.serviceAssignment(assignment.id, target, preset);
  }

  /** Switches single rules or protections on or off for this service only. */
  async setOverrides(
    subscriptionId: string,
    itemId: string,
    assignmentId: string,
    overrides: Record<string, boolean>,
    actor: NetworkAccessOptions,
  ): Promise<NetworkServicePresetDto> {
    const { target, assignment, preset } = await this.assignmentForWrite(subscriptionId, itemId, assignmentId, actor);
    const normalized = unwrap(normalizeOverrides(overrides, assignment.appliedSpec ?? preset.spec));

    await this.applyService.apply(assignment, preset, actor, { overrides: normalized, keepVersion: true });

    return await this.serviceAssignment(assignment.id, target, preset);
  }

  /** Brings the service to the newest version (confirmation of an available update, or another try). */
  async updateService(
    subscriptionId: string,
    itemId: string,
    assignmentId: string,
    actor: NetworkAccessOptions,
  ): Promise<NetworkServicePresetDto> {
    const { target, assignment, preset } = await this.assignmentForWrite(subscriptionId, itemId, assignmentId, actor);

    // Setting up IDS / IPS takes longer than a request: the rollout does it.
    if (preset.kind === 'ips' && assignment.appliedVersion === null) {
      await this.presetAccess.assertNoCooldown(preset, actor);
      await this.assignmentsRepository.setStates([assignment.id], 'pending');
      await this.rollout.start(preset.id);
    } else {
      await this.applyService.apply(assignment, preset, actor);
    }

    return await this.serviceAssignment(assignment.id, target, preset);
  }

  /** The service keeps the rules or settings as its own. Refused while a change runs: it may be the one of the preset. */
  async detach(
    subscriptionId: string,
    itemId: string,
    assignmentId: string,
    actor: NetworkAccessOptions,
  ): Promise<void> {
    const { target, preset } = await this.changes.whileIdle(itemId, async () => {
      const found = await this.assignmentForWrite(subscriptionId, itemId, assignmentId, actor);

      if (found.assignment.kind === 'ips') {
        await this.ipsPresets.assertIdle(itemId);
        await this.ipsConfig.keepPresetSettings(itemId, found.assignment);
      }

      await this.assignmentsRepository.delete(found.assignment.id);

      return found;
    });

    await this.access.recordAction(target, actor, {
      action: 'detach',
      resourceType: `${preset.kind}_preset`,
      resourceId: preset.id,
    });
  }

  private async assignmentForWrite(
    subscriptionId: string,
    itemId: string,
    assignmentId: string,
    actor: NetworkAccessOptions,
  ): Promise<{
    target: NetworkTarget;
    assignment: NetworkManagerPresetAssignmentEntity;
    preset: NetworkManagerPresetEntity;
  }> {
    const target = await this.access.getTarget(subscriptionId, itemId, actor, 'write');
    const assignment = await this.assignmentsRepository.findByIdAndItemId(assignmentId, itemId);
    const preset = assignment ? await this.presetsRepository.findById(assignment.presetId) : null;

    if (!assignment || !preset) throw new NotFoundException('Preset not found on this service');

    return { target, assignment, preset };
  }

  private async serviceAssignment(
    assignmentId: string,
    target: NetworkTarget,
    preset: NetworkManagerPresetEntity,
  ): Promise<NetworkServicePresetDto> {
    const assignment = await this.assignmentsRepository.findByIdAndItemId(assignmentId, target.item.id);

    if (!assignment) throw new NotFoundException('Preset not found on this service');

    return toServicePresetDto(assignment, preset, networkServiceName(target.item));
  }
}
