import { randomUUID } from 'node:crypto';

import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import {
  type AlertPresetDto,
  AlertPresetInputDto,
  type AlertPresetServiceDto,
  type AlertServiceRowDto,
} from '../dto/alert-manager.dto';
import type { AlertPresetAssignmentEntity } from '../entities/alert-preset-assignment.entity';
import type { AlertPresetEntity } from '../entities/alert-preset.entity';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertPresetsRepository } from '../repositories/alert-presets.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import type { AlertActor, AlertServiceContext } from '../types/alert-access.types';
import type { AlertPresetRule } from '../types/alert-presets.types';
import { alertConflict } from '../utils/alert-errors.utils';
import { normalizeAlertName } from '../utils/alert-name.utils';
import { countOverrides } from '../utils/alert-rules.utils';
import { alertServiceName } from '../utils/alert-service-name.utils';

import { AlertAccessService } from './alert-access.service';
import { AlertEventsService } from './alert-events.service';
import { AlertRulesService } from './alert-rules.service';

/**
 * Presets stay linked: a change reaches every service that uses the preset at once, except where rules were switched on
 * or off on the service itself. There the customer confirms the update, and their switches are kept.
 */
@Injectable()
export class AlertPresetsService {
  constructor(
    private readonly presets: AlertPresetsRepository,
    private readonly ruleRows: AlertRulesRepository,
    private readonly access: AlertAccessService,
    private readonly rules: AlertRulesService,
    private readonly events: AlertEventsService,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  async list(actor: AlertActor, userId?: string): Promise<AlertPresetDto[]> {
    const rows =
      actor.asAdmin && !userId
        ? await this.presets.listAll()
        : await this.presets.listVisibleTo(this.access.ownerOf(actor, userId));

    return await Promise.all(rows.map((row) => this.toDto(row, actor, userId)));
  }

  async get(id: string, actor: AlertActor): Promise<AlertPresetDto> {
    return await this.toDto(await this.requireVisible(id, actor), actor);
  }

  /** Services with the add-on (where presets can be used and rules exist). */
  async listServices(actor: AlertActor, userId?: string): Promise<AlertServiceRowDto[]> {
    const items =
      actor.asAdmin && !userId
        ? await this.access.runningServices()
        : await this.access.servicesOf(this.access.ownerOf(actor, userId));

    return items.map((item) => ({
      subscriptionId: item.subscriptionId,
      itemId: item.id,
      serviceName: alertServiceName(item),
      userId: item.subscription?.userId ?? userId ?? actor.userId ?? '',
      suspended: !!item.suspendedAt,
    }));
  }

  async create(dto: AlertPresetInputDto, actor: AlertActor): Promise<AlertPresetDto> {
    await this.access.assertAvailable(actor);

    // An admin without a customer provides the preset to everyone.
    const userId = actor.asAdmin ? (dto.userId ?? null) : this.access.ownerOf(actor);

    if (userId) {
      await this.access.assertCustomer(actor, userId);

      const max = this.settings.maxPresets;

      if ((await this.presets.listOwnedBy(userId)).length >= max) {
        throw alertConflict('too_many_presets', `At most ${max} presets are allowed`);
      }
    }

    const row = await this.presets.create({
      userId,
      name: normalizeAlertName(dto.name),
      description: dto.description?.trim() || null,
      version: 1,
      rules: await this.normalizeRules(dto, userId, []),
    });

    await this.audit(row, actor, 'create');

    return await this.toDto(row, actor);
  }

  async update(id: string, dto: AlertPresetInputDto, actor: AlertActor): Promise<AlertPresetDto> {
    const row = await this.requireEditable(id, actor);

    await this.access.assertAvailable(actor);

    const rules = await this.normalizeRules(dto, row.userId, row.rules);
    const changed = JSON.stringify(rules) !== JSON.stringify(row.rules);

    row.name = normalizeAlertName(dto.name);
    row.description = dto.description?.trim() || null;
    row.rules = rules;

    if (changed) row.version += 1;

    const saved = await this.presets.save(row);

    if (changed) await this.rollOut(saved);

    await this.audit(saved, actor, 'update');

    return await this.toDto(saved, actor);
  }

  /** Ends the preset everywhere. By default services keep its rules as their own; suspended ones always do. */
  async remove(id: string, actor: AlertActor, keepRules: boolean): Promise<void> {
    const row = await this.requireEditable(id, actor);
    const assignments = await this.presets.listAssignments({ presetId: row.id });
    const suspended = await this.suspendedOf(assignments);

    for (const assignment of assignments) {
      await this.end(assignment, row, keepRules || suspended.has(assignment.subscriptionItemId));
    }

    await this.presets.delete(row.id);
    await this.audit(row, actor, 'delete', { keepRules });
  }

  async assign(id: string, itemIds: readonly string[], actor: AlertActor): Promise<AlertPresetDto> {
    const row = await this.requireVisible(id, actor);
    const contexts: AlertServiceContext[] = [];

    for (const itemId of new Set(itemIds)) {
      const context = await this.access.assertItem(itemId, actor, { change: true, ownerUserId: row.userId });

      if (!(await this.presets.findAssignment(row.id, itemId))) {
        await this.rules.assertRoom(itemId, row.rules.length);
        contexts.push(context);
      }
    }

    // All services are checked before the first one changes.
    for (const context of contexts) {
      try {
        const assignment = await this.presets.createAssignment({
          presetId: row.id,
          userId: context.ownerUserId,
          subscriptionId: context.subscription.id,
          subscriptionItemId: context.item.id,
          appliedVersion: row.version,
        });

        await this.apply(assignment, row);
      } catch (error) {
        // Assigned by a request at the same time.
        if (!isUniqueConstraintViolation(error)) throw error;
      }

      await this.audit(row, actor, 'assign', undefined, context);
    }

    return await this.toDto(row, actor);
  }

  /** Confirms the waiting update of one service; switches set on the service stay. */
  async confirmUpdate(id: string, itemId: string, actor: AlertActor): Promise<AlertPresetDto> {
    const row = await this.requireVisible(id, actor);
    const { assignment, context } = await this.requireAssignment(row, itemId, actor);
    const known = new Set((await this.presetRows(assignment, row)).map((rule) => rule.originKey));

    await this.rules.assertRoom(itemId, row.rules.filter((rule) => !known.has(`${row.id}:${rule.id}`)).length);
    await this.apply(assignment, row);
    await this.audit(row, actor, 'apply', undefined, context);

    return await this.toDto(row, actor);
  }

  async detach(id: string, itemId: string, actor: AlertActor, keepRules: boolean): Promise<AlertPresetDto> {
    const row = await this.requireVisible(id, actor);
    const { assignment, context } = await this.requireAssignment(row, itemId, actor);

    await this.end(assignment, row, keepRules);
    await this.audit(row, actor, 'detach', { keepRules }, context);

    return await this.toDto(row, actor);
  }

  /** Updates services without own switches; the others (also full and suspended ones) show that an update is available. */
  private async rollOut(preset: AlertPresetEntity): Promise<void> {
    const assignments = await this.presets.listAssignments({ presetId: preset.id });
    const suspended = await this.suspendedOf(assignments);

    for (const assignment of assignments) {
      if (suspended.has(assignment.subscriptionItemId)) continue;

      const rows = await this.presetRows(assignment, preset);

      if (countOverrides(rows, preset.id) > 0) continue;

      const known = new Set(rows.map((rule) => rule.originKey));
      const added = preset.rules.filter((rule) => !known.has(`${preset.id}:${rule.id}`)).length;

      try {
        await this.rules.assertRoom(assignment.subscriptionItemId, added);
      } catch {
        continue;
      }

      await this.apply(assignment, preset);
    }
  }

  /** Nothing changes on a suspended service. */
  private async suspendedOf(assignments: readonly AlertPresetAssignmentEntity[]): Promise<Set<string>> {
    return await this.access.suspendedAmong(assignments.map((assignment) => assignment.subscriptionItemId));
  }

  private async apply(assignment: AlertPresetAssignmentEntity, preset: AlertPresetEntity): Promise<void> {
    const rows = await this.presetRows(assignment, preset);
    const wanted = new Set<string>();

    for (const rule of preset.rules) {
      const originKey = `${preset.id}:${rule.id}`;
      const existing = rows.find((row) => row.originKey === originKey);
      const data = {
        name: rule.name,
        severity: rule.severity,
        condition: rule.condition,
        reminderMinutes: rule.reminderMinutes,
        channelIds: rule.channelIds,
      };

      wanted.add(originKey);

      if (existing) {
        const enabled = existing.enabledOverride ? existing.enabled : rule.enabled;

        await this.rules.applyChange(existing, {
          ...data,
          enabled,
          enabledOverride: enabled !== rule.enabled,
        });
      } else {
        await this.ruleRows.create({
          ...data,
          enabled: rule.enabled,
          userId: assignment.userId,
          subscriptionId: assignment.subscriptionId,
          subscriptionItemId: assignment.subscriptionItemId,
          origin: 'preset',
          originKey,
          nameDe: null,
        });
      }
    }

    for (const row of rows) {
      if (!wanted.has(row.originKey ?? '')) await this.rules.deleteRow(row);
    }

    await this.presets.updateAssignment(assignment.id, preset.version);
  }

  private async end(
    assignment: AlertPresetAssignmentEntity,
    preset: AlertPresetEntity,
    keepRules: boolean,
  ): Promise<void> {
    for (const row of await this.presetRows(assignment, preset)) {
      if (keepRules) {
        await this.ruleRows.update(row.id, { origin: 'own', originKey: null, enabledOverride: false });
      } else {
        await this.rules.deleteRow(row);
      }
    }

    await this.presets.deleteAssignment(assignment.id);
  }

  private async presetRows(
    assignment: AlertPresetAssignmentEntity,
    preset: AlertPresetEntity,
  ): Promise<AlertRuleEntity[]> {
    return (await this.ruleRows.listByItem(assignment.subscriptionItemId)).filter(
      (row) => row.origin === 'preset' && row.originKey?.startsWith(`${preset.id}:`),
    );
  }

  private async normalizeRules(
    dto: AlertPresetInputDto,
    userId: string | null,
    previous: readonly AlertPresetRule[],
  ): Promise<AlertPresetRule[]> {
    const known = new Set(previous.map((rule) => rule.id));
    const rules: AlertPresetRule[] = [];

    for (const input of dto.rules) {
      if (!userId && input.channelIds?.length) {
        throw new BadRequestException('Presets for every customer use the default channel of each customer');
      }

      const { name, severity, condition, reminderMinutes, channelIds } = await this.rules.input(userId ?? '', input);
      // Only ids of this preset are kept, each once.
      const id = input.id && known.delete(input.id) ? input.id : randomUUID();

      rules.push({ id, name, severity, condition, enabled: input.enabled ?? true, reminderMinutes, channelIds });
    }

    return rules;
  }

  private async requireVisible(id: string, actor: AlertActor): Promise<AlertPresetEntity> {
    const row = await this.presets.findById(id);

    if (!row || (actor.asAdmin !== true && row.userId !== null && row.userId !== actor.userId)) {
      throw new NotFoundException('Alert preset not found');
    }

    return row;
  }

  private async requireEditable(id: string, actor: AlertActor): Promise<AlertPresetEntity> {
    const row = await this.requireVisible(id, actor);

    if (row.userId === null && actor.asAdmin !== true) {
      throw new ForbiddenException('This preset is provided and cannot be changed');
    }

    return row;
  }

  private async requireAssignment(
    preset: AlertPresetEntity,
    itemId: string,
    actor: AlertActor,
  ): Promise<{ assignment: AlertPresetAssignmentEntity; context: AlertServiceContext }> {
    const context = await this.access.assertItem(itemId, actor, { change: true });
    const assignment = await this.presets.findAssignment(preset.id, itemId);

    if (!assignment) throw new NotFoundException('This service does not use the preset');

    return { assignment, context };
  }

  private async audit(
    row: AlertPresetEntity,
    actor: AlertActor,
    action: string,
    context?: Record<string, unknown>,
    service?: AlertServiceContext,
  ): Promise<void> {
    await this.events.record(service?.ownerUserId ?? row.userId ?? actor.actorUserId ?? '', actor, {
      resourceType: 'preset',
      action,
      resourceId: row.id,
      ...(service ? { subscriptionId: service.subscription.id, itemId: service.item.id } : {}),
      context: { name: row.name, provided: row.userId === null, ...(context ?? {}) },
    });
  }

  /** Customers see only their own services on a provided preset. */
  private async toDto(row: AlertPresetEntity, actor: AlertActor, forUserId?: string): Promise<AlertPresetDto> {
    const userId = actor.asAdmin ? forUserId : actor.userId;
    const assignments = await this.presets.listAssignments({ presetId: row.id, ...(userId ? { userId } : {}) });
    const items = await this.usableItems([...new Set(assignments.map((assignment) => assignment.userId))]);
    const rows = await this.ruleRows.listByItems(assignments.map((assignment) => assignment.subscriptionItemId));

    return {
      id: row.id,
      userId: row.userId,
      provided: row.userId === null,
      editable: row.userId !== null || actor.asAdmin === true,
      name: row.name,
      description: row.description ?? null,
      rules: row.rules,
      services: assignments.flatMap((assignment): AlertPresetServiceDto[] => {
        const item = items.get(assignment.subscriptionItemId);

        return item
          ? [
              {
                subscriptionId: assignment.subscriptionId,
                itemId: assignment.subscriptionItemId,
                serviceName: alertServiceName(item),
                userId: assignment.userId,
                updateAvailable: assignment.appliedVersion !== row.version,
                overrides: countOverrides(
                  rows.filter((rule) => rule.subscriptionItemId === assignment.subscriptionItemId),
                  row.id,
                ),
              },
            ]
          : [];
      }),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async usableItems(userIds: readonly string[]): Promise<Map<string, ServiceRecord>> {
    const items = await Promise.all(userIds.map((userId) => this.access.servicesOf(userId)));

    return new Map(items.flat().map((item) => [item.id, item]));
  }
}
