import {
  ADDON_OFFERS,
  type AddonOffersApi,
  AUDIT_LOG,
  type AuditLogApi,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';

import { NETWORK_MANAGER_MODULE_KEY } from '../../constants/network-manager.constants';
import {
  MAX_NETWORK_PRESETS_PER_USER,
  NETWORK_PRESET_IN_USE_CODE,
  NETWORK_PRESET_READ_ONLY_CODE,
  type NetworkPresetKind,
} from '../../constants/network-presets.constants';
import type {
  AdminCreateNetworkPresetDto,
  NetworkPresetAssignResultDto,
  NetworkPresetDetailDto,
  NetworkPresetDto,
  NetworkPresetServiceDto,
  NetworkPresetServiceRefDto,
  UpdateNetworkPresetDto,
} from '../../dto/network-presets.dto';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import type { NetworkAccessOptions, NetworkTarget } from '../../types/network-manager.types';
import type { NetworkPresetSpec } from '../../types/network-presets.types';
import { unwrap } from '../../utils/network-errors.utils';
import { resolveNetworkManagerConfig } from '../../utils/network-manager-config.utils';
import { isStopped, networkServiceName, toAssignmentDto, toPresetDto } from '../../utils/presets/preset-dtos.utils';
import { assertSameOwner, changedMeanwhile, requireUser, uniqueName } from '../../utils/presets/preset-owners.utils';
import {
  normalizePresetDescription,
  normalizePresetName,
  normalizePresetSpec,
  samePresetSpec,
} from '../../utils/presets/presets.utils';
import { NetworkManagerAccessService } from '../network-manager-access.service';

import { NetworkManagerPresetAccessService } from './network-manager-preset-access.service';
import { NetworkManagerPresetRolloutService } from './network-manager-preset-rollout.service';

/**
 * Presets of firewall rules and IDS / IPS settings. Customers have own presets and use the provided ones read-only; admins
 * manage both. A changed preset goes to servers without overrides by itself; servers with overrides wait for a confirmation.
 */
@Injectable()
export class NetworkManagerPresetsService {
  constructor(
    private readonly access: NetworkManagerAccessService,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_OFFERS) private readonly offers: AddonOffersApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    private readonly presetAccess: NetworkManagerPresetAccessService,
    private readonly rollout: NetworkManagerPresetRolloutService,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  async list(kind: NetworkPresetKind, actor: NetworkAccessOptions): Promise<NetworkPresetDto[]> {
    const presets = actor.asAdmin
      ? await this.presetsRepository.listAll(kind)
      : await this.presetsRepository.listUsable(kind, requireUser(actor));
    const assignments = await this.presetAccess.visibleAssignments(
      presets.map((preset) => preset.id),
      actor,
    );

    return presets.map((preset) =>
      toPresetDto(
        preset,
        actor,
        assignments.filter((assignment) => assignment.presetId === preset.id),
      ),
    );
  }

  async get(id: string, actor: NetworkAccessOptions): Promise<NetworkPresetDetailDto> {
    const preset = await this.presetAccess.usablePreset(id, actor);
    const assignments = await this.presetAccess.visibleAssignments([id], actor);
    const names = await this.serviceNames(assignments);

    return {
      ...toPresetDto(preset, actor, assignments),
      assignments: assignments.map((assignment) => toAssignmentDto(assignment, preset, names.get(assignment.itemId))),
    };
  }

  /** Presets can be prepared before a service exists, as long as the add-on can be ordered. */
  async create(dto: AdminCreateNetworkPresetDto, actor: NetworkAccessOptions): Promise<NetworkPresetDetailDto> {
    const userId = actor.asAdmin ? (dto.userId ?? null) : requireUser(actor);

    if (!actor.asAdmin) await this.offers.assertAvailable(requireUser(actor), NETWORK_MANAGER_MODULE_KEY);

    const name = unwrap(normalizePresetName(dto.name));
    const description = unwrap(normalizePresetDescription(dto.description));
    const spec = unwrap(normalizePresetSpec(dto.kind, { rules: dto.rules ?? [], ips: dto.ips }));

    if ((await this.presetsRepository.countByUser(userId, dto.kind)) >= MAX_NETWORK_PRESETS_PER_USER) {
      throw new BadRequestException(`At most ${MAX_NETWORK_PRESETS_PER_USER} presets`);
    }

    const preset = await uniqueName(() =>
      this.presetsRepository.create({ kind: dto.kind, userId, name, description, spec }),
    );

    await this.audit('create', preset, actor);

    return await this.get(preset.id, actor);
  }

  async update(id: string, dto: UpdateNetworkPresetDto, actor: NetworkAccessOptions): Promise<NetworkPresetDetailDto> {
    const preset = await this.ownPreset(id, actor);

    if (preset.version !== dto.version) throw changedMeanwhile();

    const name = dto.name === undefined ? preset.name : unwrap(normalizePresetName(dto.name));
    const description =
      dto.description === undefined ? preset.description : unwrap(normalizePresetDescription(dto.description));
    const input = preset.kind === 'firewall' ? dto.rules : dto.ips;
    const spec =
      input === undefined
        ? preset.spec
        : unwrap(normalizePresetSpec(preset.kind, { rules: dto.rules, ips: dto.ips }, preset.spec));
    const changed = !samePresetSpec(spec, preset.spec);

    if (
      !(await uniqueName(() =>
        this.presetsRepository.update(preset, { name, description, ...(changed ? { spec } : {}) }),
      ))
    ) {
      throw changedMeanwhile();
    }

    await this.audit('update', preset, actor);

    if (changed) await this.markOutdated(preset.id, spec, preset.version + 1, actor);

    return await this.get(id, actor);
  }

  /** Only presets without services: detaching decides what happens to the rules on every server. */
  async remove(id: string, actor: NetworkAccessOptions): Promise<void> {
    const preset = await this.ownPreset(id, actor);

    if ((await this.assignmentsRepository.listByPresetIds([id])).length > 0) {
      throw new ConflictException({
        message: 'The preset is used by services: detach it there first',
        code: NETWORK_PRESET_IN_USE_CODE,
      });
    }

    await this.presetsRepository.delete(id);
    await this.audit('delete', preset, actor);
  }

  /** Services of one customer with the add-on (admins name the customer). */
  async listServices(actor: NetworkAccessOptions, requestedUserId?: string): Promise<NetworkPresetServiceDto[]> {
    const userId = actor.asAdmin ? requestedUserId : requireUser(actor);

    if (!userId) throw new BadRequestException('userId is required');

    const items = await this.services.findLiveProvisionedWithActiveModule(userId, NETWORK_MANAGER_MODULE_KEY);

    return await Promise.all(
      items.map(async (item) => ({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        name: networkServiceName(item),
        subscriptionNumber: item.subscription?.number ?? null,
        presetIds: (await this.assignmentsRepository.listByItemId(item.id)).map((assignment) => assignment.presetId),
      })),
    );
  }

  /** Adds the preset to services; the rollout runs in the background, one server after another. */
  async assign(
    id: string,
    services: readonly NetworkPresetServiceRefDto[],
    actor: NetworkAccessOptions,
  ): Promise<NetworkPresetAssignResultDto> {
    const preset = await this.presetAccess.usablePreset(id, actor);
    const targets: NetworkTarget[] = [];

    // Every service is checked before the first one is changed.
    for (const service of services) {
      const target = await this.access.getTarget(service.subscriptionId, service.itemId, actor, 'write');

      assertSameOwner(preset, target);
      targets.push(target);
    }

    await this.presetAccess.assertNoCooldown(preset, actor);

    let assigned = 0;

    for (const target of targets) {
      if (await this.presetAccess.tryAssign(preset, target, false)) {
        assigned += 1;
        await this.access.recordAction(target, actor, {
          action: 'assign',
          resourceType: `${preset.kind}_preset`,
          resourceId: preset.id,
        });
      }
    }

    if (assigned > 0) await this.rollout.start(id);

    return { assigned, skipped: targets.length - assigned };
  }

  /**
   * Goes on with a stopped rollout: failed servers are tried again. Customers resume the part of their own services (also
   * of a provided preset, some time after the failure), admins every part at any time.
   */
  async resumeRollout(id: string, actor: NetworkAccessOptions): Promise<NetworkPresetDetailDto> {
    const preset = await this.presetAccess.usablePreset(id, actor);
    const stopped = (await this.presetAccess.visibleAssignments([id], actor)).filter(isStopped);
    const ids: string[] = [];
    let refused: unknown;

    // A service that cannot be changed (read-only, suspended) does not keep the others from going on.
    for (const assignment of stopped) {
      try {
        await this.access.getTarget(assignment.subscriptionId, assignment.itemId, actor, 'write');
        ids.push(assignment.id);
      } catch (error: unknown) {
        refused ??= error;
      }
    }

    if (ids.length > 0) {
      await this.presetAccess.assertNoCooldown(preset, actor);
      await this.assignmentsRepository.setStates(ids, 'pending');
      await this.rollout.start(id);
    } else if (refused) {
      throw refused;
    }

    return await this.get(id, actor);
  }

  /**
   * After a change of the content: servers without overrides get it by themselves; servers with overrides, and servers
   * the customer may only read, wait for a confirmation.
   */
  private async markOutdated(
    presetId: string,
    spec: NetworkPresetSpec,
    version: number,
    actor: NetworkAccessOptions,
  ): Promise<void> {
    let pending = false;

    for (const assignment of await this.assignmentsRepository.listByPresetIds([presetId])) {
      if (assignment.appliedSpec && assignment.state !== 'failed' && samePresetSpec(assignment.appliedSpec, spec)) {
        await this.assignmentsRepository.update(assignment.id, { state: 'sync', appliedVersion: version, error: null });
        continue;
      }

      const confirm =
        Object.keys(assignment.overrides).length > 0 ||
        (!actor.asAdmin && (await this.isReadOnly(assignment.subscriptionId)));

      await this.assignmentsRepository.update(assignment.id, {
        state: confirm ? 'update_available' : 'pending',
        error: null,
      });
      pending ||= !confirm;
    }

    if (pending) await this.rollout.start(presetId);
  }

  private async isReadOnly(subscriptionId: string): Promise<boolean> {
    const row = (await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId)).find(
      (candidate) => candidate.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY,
    );

    return resolveNetworkManagerConfig(row?.addon?.configDefaultValues).customerAccess === 'read';
  }

  private async ownPreset(id: string, actor: NetworkAccessOptions): Promise<NetworkManagerPresetEntity> {
    const preset = await this.presetAccess.usablePreset(id, actor);

    if (!actor.asAdmin && preset.userId === null) {
      throw new ForbiddenException({
        message: 'Provided presets cannot be changed',
        code: NETWORK_PRESET_READ_ONLY_CODE,
      });
    }

    return preset;
  }

  private async serviceNames(
    assignments: readonly NetworkManagerPresetAssignmentEntity[],
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();

    for (const { itemId } of assignments) {
      const item = await this.services.findByIdWithRelations(itemId);

      if (item) names.set(itemId, networkServiceName(item));
    }

    return names;
  }

  private async audit(action: string, preset: NetworkManagerPresetEntity, actor: NetworkAccessOptions): Promise<void> {
    await this.auditLog.log({
      process: `network_manager.preset.${action}`,
      level: 'info',
      message: `Network: ${action} ${preset.kind} preset ${preset.id}`,
      userId: preset.userId ?? actor.actorUserId ?? actor.userId,
      correlationId: `network-manager:preset:${preset.id}`,
      context: {
        presetId: preset.id,
        kind: preset.kind,
        provided: preset.userId === null,
        actorUserId: actor.actorUserId ?? actor.userId ?? null,
        asAdmin: !!actor.asAdmin,
      },
    });
  }
}
