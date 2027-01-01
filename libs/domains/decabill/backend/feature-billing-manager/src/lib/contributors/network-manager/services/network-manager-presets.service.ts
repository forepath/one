import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { AddonOfferingService } from '../../../services/addon-offering.service';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import {
  MAX_NETWORK_PRESETS_PER_USER,
  NETWORK_PRESET_ASSIGNED_CODE,
  NETWORK_PRESET_COOLDOWN_CODE,
  NETWORK_PRESET_COOLDOWN_MS,
  NETWORK_PRESET_IN_USE_CODE,
  NETWORK_PRESET_NAME_CODE,
  NETWORK_PRESET_READ_ONLY_CODE,
  type NetworkPresetKind,
  type NetworkPresetState,
} from '../constants/network-presets.constants';
import type {
  AdminCreateNetworkPresetDto,
  NetworkPresetAssignmentDto,
  NetworkPresetAssignResultDto,
  NetworkPresetDetailDto,
  NetworkPresetDto,
  NetworkPresetRuleDto,
  NetworkPresetServiceDto,
  NetworkPresetServiceRefDto,
  NetworkServicePresetDto,
  NetworkServicePresetsDto,
  UpdateNetworkPresetDto,
} from '../dto/network-presets.dto';
import type { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../entities/network-manager-preset.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetRolloutsRepository } from '../repositories/network-manager-preset-rollouts.repository';
import { NetworkManagerPresetsRepository } from '../repositories/network-manager-presets.repository';
import { formatRulePort } from '../utils/network-manager-validation.utils';
import {
  isFirewallPresetSpec,
  normalizeOverrides,
  normalizePresetDescription,
  normalizePresetName,
  normalizePresetSpec,
  pruneOverrides,
  samePresetSpec,
  type NetworkPresetRule,
  type NetworkPresetSpec,
} from '../utils/network-presets.utils';

import { NetworkManagerIpsService } from './network-manager-ips.service';
import { NetworkManagerPresetApplyService } from './network-manager-preset-apply.service';
import { NetworkManagerPresetRolloutService } from './network-manager-preset-rollout.service';
import {
  NetworkManagerService,
  resolveNetworkManagerConfig,
  unwrap,
  type NetworkAccessOptions,
  type NetworkTarget,
} from './network-manager.service';

/**
 * Presets of firewall rules and IDS / IPS settings, and their services. Customers have own presets and use the
 * provided ones read-only; admins manage both. A changed preset goes to servers without overrides by itself; servers
 * with overrides wait for a confirmation.
 */
@Injectable()
export class NetworkManagerPresetsService {
  constructor(
    private readonly network: NetworkManagerService,
    private readonly ips: NetworkManagerIpsService,
    private readonly applyService: NetworkManagerPresetApplyService,
    private readonly rollout: NetworkManagerPresetRolloutService,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly rolloutsRepository: NetworkManagerPresetRolloutsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly offering: AddonOfferingService,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  // ---- presets ----

  async list(kind: NetworkPresetKind, actor: NetworkAccessOptions): Promise<NetworkPresetDto[]> {
    const presets = actor.asAdmin
      ? await this.presetsRepository.findAll(kind)
      : await this.presetsRepository.findUsable(kind, requireUser(actor));
    const assignments = await this.visibleAssignments(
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
    const preset = await this.usablePreset(id, actor);
    const assignments = await this.visibleAssignments([id], actor);
    const names = await this.serviceNames(assignments);

    return {
      ...toPresetDto(preset, actor, assignments),
      assignments: assignments.map((assignment) => toAssignmentDto(assignment, preset, names.get(assignment.itemId))),
    };
  }

  /** Presets can be prepared before a service exists, as long as the add-on can be ordered. */
  async create(dto: AdminCreateNetworkPresetDto, actor: NetworkAccessOptions): Promise<NetworkPresetDetailDto> {
    const userId = actor.asAdmin ? (dto.userId ?? null) : requireUser(actor);

    if (!actor.asAdmin) await this.offering.assertAvailable(requireUser(actor), NETWORK_MANAGER_MODULE_KEY);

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

    if ((await this.assignmentsRepository.findByPresetIds([id])).length > 0) {
      throw new ConflictException({
        message: 'The preset is used by services: detach it there first',
        code: NETWORK_PRESET_IN_USE_CODE,
      });
    }

    await this.presetsRepository.delete(id);
    await this.audit('delete', preset, actor);
  }

  /** Services of one customer with the add-on (admins name the customer). */
  async services(actor: NetworkAccessOptions, requestedUserId?: string): Promise<NetworkPresetServiceDto[]> {
    const userId = actor.asAdmin ? requestedUserId : requireUser(actor);

    if (!userId) throw new BadRequestException('userId is required');

    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
      userId,
      NETWORK_MANAGER_MODULE_KEY,
    );

    return await Promise.all(
      items.map(async (item) => ({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        name: networkServiceName(item),
        subscriptionNumber: item.subscription?.number ?? null,
        presetIds: (await this.assignmentsRepository.findByItemId(item.id)).map((assignment) => assignment.presetId),
      })),
    );
  }

  /** Adds the preset to services; the rollout runs in the background, one server after another. */
  async assign(
    id: string,
    services: readonly NetworkPresetServiceRefDto[],
    actor: NetworkAccessOptions,
  ): Promise<NetworkPresetAssignResultDto> {
    const preset = await this.usablePreset(id, actor);
    const targets: NetworkTarget[] = [];

    // Every service is checked before the first one is changed.
    for (const service of services) {
      const target = await this.network.target(service.subscriptionId, service.itemId, actor, 'write');

      assertSameOwner(preset, target);
      targets.push(target);
    }

    await this.assertNoCooldown(preset, actor);

    let assigned = 0;

    for (const target of targets) {
      if (await this.tryAssign(preset, target, false)) {
        assigned += 1;
        await this.network.audit(target, actor, {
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
    const preset = await this.usablePreset(id, actor);
    const stopped = (await this.visibleAssignments([id], actor)).filter(isStopped);
    const ids: string[] = [];
    let refused: unknown;

    // A service that cannot be changed (read-only, suspended) does not keep the others from going on.
    for (const assignment of stopped) {
      try {
        await this.network.target(assignment.subscriptionId, assignment.itemId, actor, 'write');
        ids.push(assignment.id);
      } catch (error: unknown) {
        refused ??= error;
      }
    }

    if (ids.length > 0) {
      await this.assertNoCooldown(preset, actor);
      await this.assignmentsRepository.setStates(ids, 'pending');
      await this.rollout.start(id);
    } else if (refused) {
      throw refused;
    }

    return await this.get(id, actor);
  }

  // ---- one service ----

  async servicePresets(
    subscriptionId: string,
    itemId: string,
    actor: NetworkAccessOptions,
  ): Promise<NetworkServicePresetsDto> {
    const target = await this.network.target(subscriptionId, itemId, actor, 'read');
    const [firewall, ips, assignments] = await Promise.all([
      this.presetsRepository.findUsable('firewall', target.ownerUserId),
      this.presetsRepository.findUsable('ips', target.ownerUserId),
      this.assignmentsRepository.findByItemId(itemId),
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
    const target = await this.network.target(subscriptionId, itemId, actor, 'write');
    const preset = await this.usablePreset(presetId, actor);

    assertSameOwner(preset, target);

    await this.assertNoCooldown(preset, actor);

    // Firewall rules are applied here: a rollout that runs already must not take the service as well.
    const assignment = await this.tryAssign(preset, target, preset.kind === 'firewall');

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
      await this.assertNoCooldown(preset, actor);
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
    const { target, preset } = await this.network.whileIdle(itemId, async () => {
      const found = await this.assignmentForWrite(subscriptionId, itemId, assignmentId, actor);

      if (found.assignment.kind === 'ips') {
        await this.ips.assertIdle(itemId);
        await this.ips.keepPresetSettings(itemId, found.assignment);
      }

      await this.assignmentsRepository.delete(found.assignment.id);

      return found;
    });

    await this.network.audit(target, actor, {
      action: 'detach',
      resourceType: `${preset.kind}_preset`,
      resourceId: preset.id,
    });
  }

  // ---- internals ----

  /**
   * After a failure of a provided preset the customer waits before a server is queued again: every try takes one of the
   * few places the customers share. Own presets are rolled out on their own and need no pause.
   */
  private async assertNoCooldown(preset: NetworkManagerPresetEntity, actor: NetworkAccessOptions): Promise<void> {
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

  private async tryAssign(
    preset: NetworkManagerPresetEntity,
    target: NetworkTarget,
    rolloutHeld: boolean,
  ): Promise<NetworkManagerPresetAssignmentEntity | null> {
    const existing = await this.assignmentsRepository.findByItemId(target.item.id);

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

    for (const assignment of await this.assignmentsRepository.findByPresetIds([presetId])) {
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
    const row = (await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId)).find(
      (candidate) => candidate.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY,
    );

    return resolveNetworkManagerConfig(row?.addon?.configDefaultValues).customerAccess === 'read';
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
    const target = await this.network.target(subscriptionId, itemId, actor, 'write');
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

  /** Own or provided preset (admins: any); 404 for the ones of other customers. */
  private async usablePreset(id: string, actor: NetworkAccessOptions): Promise<NetworkManagerPresetEntity> {
    const preset = await this.presetsRepository.findById(id);

    if (!preset || (!actor.asAdmin && preset.userId !== null && preset.userId !== actor.userId)) {
      throw new NotFoundException('Preset not found');
    }

    return preset;
  }

  private async ownPreset(id: string, actor: NetworkAccessOptions): Promise<NetworkManagerPresetEntity> {
    const preset = await this.usablePreset(id, actor);

    if (!actor.asAdmin && preset.userId === null) {
      throw new ForbiddenException({
        message: 'Provided presets cannot be changed',
        code: NETWORK_PRESET_READ_ONLY_CODE,
      });
    }

    return preset;
  }

  /** Customers never learn which other services use a provided preset. */
  private async visibleAssignments(
    presetIds: readonly string[],
    actor: NetworkAccessOptions,
  ): Promise<NetworkManagerPresetAssignmentEntity[]> {
    const assignments = await this.assignmentsRepository.findByPresetIds(presetIds);

    if (actor.asAdmin || assignments.length === 0) return assignments;

    const own = new Set(
      (
        await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
          requireUser(actor),
          NETWORK_MANAGER_MODULE_KEY,
        )
      ).map((item) => item.id),
    );

    return assignments.filter((assignment) => own.has(assignment.itemId));
  }

  private async serviceNames(
    assignments: readonly NetworkManagerPresetAssignmentEntity[],
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();

    for (const { itemId } of assignments) {
      const item = await this.subscriptionItemsRepository.findByIdWithRelations(itemId);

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

export function networkServiceName(item: SubscriptionItemEntity): string {
  return (item.displayName?.trim() || item.hostname?.trim() || item.subscription?.number || item.id).slice(0, 255);
}

function toPresetDto(
  preset: NetworkManagerPresetEntity,
  actor: NetworkAccessOptions,
  assignments: readonly NetworkManagerPresetAssignmentEntity[],
): NetworkPresetDto {
  const count = (state: NetworkPresetState) => assignments.filter((assignment) => assignment.state === state).length;

  return {
    id: preset.id,
    kind: preset.kind,
    userId: actor.asAdmin || preset.userId === null ? preset.userId : (actor.userId ?? null),
    provided: preset.userId === null,
    readOnly: !actor.asAdmin && preset.userId === null,
    name: preset.name,
    description: preset.description,
    version: preset.version,
    ...toSpecDto(preset.spec),
    rolloutState: visibleRolloutState(preset, assignments),
    assignmentCounts: {
      pending: count('pending'),
      sync: count('sync'),
      update_available: count('update_available'),
      failed: count('failed'),
    },
    createdAt: preset.createdAt.toISOString(),
    updatedAt: preset.updatedAt.toISOString(),
  };
}

/** Failed, or waiting behind a failed service of the same customer. */
function isStopped(assignment: NetworkManagerPresetAssignmentEntity): boolean {
  return assignment.state === 'failed' || assignment.rolloutHeld;
}

/** State for the services the caller sees: customers never learn about the rollout to others. */
function visibleRolloutState(
  preset: NetworkManagerPresetEntity,
  assignments: readonly NetworkManagerPresetAssignmentEntity[],
): NetworkPresetDto['rolloutState'] {
  if (assignments.some(isStopped)) return 'halted';

  return preset.rolloutState === 'running' && assignments.some(({ state }) => state === 'pending') ? 'running' : 'idle';
}

function toSpecDto(spec: NetworkPresetSpec): Pick<NetworkPresetDto, 'rules' | 'ips'> {
  return isFirewallPresetSpec(spec) ? { rules: spec.rules.map(toRuleDto), ips: null } : { rules: null, ips: spec };
}

function toRuleDto(rule: NetworkPresetRule): NetworkPresetRuleDto {
  return {
    id: rule.id,
    enabled: rule.enabled,
    action: rule.action,
    protocol: rule.protocol,
    port: formatRulePort(rule),
    source: rule.source,
    destination: rule.destination ?? null,
    inInterface: rule.inInterface ?? null,
    family: rule.family,
    comment: rule.comment || null,
  };
}

function toAssignmentDto(
  assignment: NetworkManagerPresetAssignmentEntity,
  preset: NetworkManagerPresetEntity,
  serviceName: string | undefined,
): NetworkPresetAssignmentDto {
  return {
    id: assignment.id,
    presetId: preset.id,
    presetName: preset.name,
    kind: assignment.kind,
    subscriptionId: assignment.subscriptionId,
    itemId: assignment.itemId,
    serviceName: serviceName ?? assignment.itemId,
    state: assignment.state,
    overrides: assignment.overrides,
    issues: assignment.issues,
    error: assignment.error,
    appliedVersion: assignment.appliedVersion,
    appliedAt: assignment.appliedAt?.toISOString() ?? null,
  };
}

function toServicePresetDto(
  assignment: NetworkManagerPresetAssignmentEntity,
  preset: NetworkManagerPresetEntity,
  serviceName: string,
): NetworkServicePresetDto {
  const spec = assignment.appliedSpec ?? preset.spec;

  return {
    ...toAssignmentDto(assignment, preset, serviceName),
    overrides: pruneOverrides(assignment.overrides, spec),
    provided: preset.userId === null,
    version: preset.version,
    ...toSpecDto(spec),
  };
}

/** A preset of one customer never reaches the server of another one, not even by an admin's mistake. */
function assertSameOwner(preset: NetworkManagerPresetEntity, target: NetworkTarget): void {
  if (preset.userId !== null && preset.userId !== target.ownerUserId) {
    throw new BadRequestException('The preset belongs to another customer');
  }
}

function requireUser(actor: NetworkAccessOptions): string {
  if (!actor.userId) throw new BadRequestException('User not authenticated');

  return actor.userId;
}

function changedMeanwhile(): ConflictException {
  return new ConflictException('The preset was changed meanwhile: load it again');
}

async function uniqueName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new ConflictException({
        message: 'A preset with this name exists already',
        code: NETWORK_PRESET_NAME_CODE,
      });
    }

    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } } | null;

  return candidate?.code === '23505' || candidate?.driverError?.code === '23505';
}
