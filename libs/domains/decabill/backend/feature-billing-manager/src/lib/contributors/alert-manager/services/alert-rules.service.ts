import { Injectable, NotFoundException } from '@nestjs/common';

import { NodeAgentMetricSamplesRepository } from '../../../node-agents/repositories/node-agent-misc.repositories';
import { isUniqueConstraintViolation } from '../../../utils/postgres-unique-violation.util';
import type { AlertEndReason } from '../constants/alert-manager.constants';
import { alertMaxRules } from '../constants/alert-manager.settings';
import type {
  AlertDatasetDto,
  AlertRuleDto,
  AlertRuleInputDto,
  AlertServiceOverviewDto,
  AlertThresholdDto,
} from '../dto/alert-manager.dto';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertPresetsRepository } from '../repositories/alert-presets.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import { AlertServicesRepository } from '../repositories/alert-services.repository';
import { normalizeAlertCondition, sameCondition, sameSource, signalUnit } from '../utils/alert-condition.utils';
import { normalizeAlertName } from '../utils/alert-name.utils';

import { AlertAccessService, alertConflict, type AlertActor, type AlertServiceContext } from './alert-access.service';
import { AlertChannelsService } from './alert-channels.service';
import { AlertDatasetsService, type AvailableDeclaredRule } from './alert-datasets.service';
import { AlertEventsService } from './alert-events.service';
import { AlertIncidentsService } from './alert-incidents.service';

const HOST_METRICS_MAX_AGE_MS = 3_600_000;
/** The times of the last check and failure stay: switching a rule off and on must not ask the source more often. */
const RESET_STATE = {
  state: 'ok',
  pendingSince: null,
  lastValue: null,
} as const;
/** Failures belong to the source: another one starts without them. */
const RESET_SOURCE = { sourceFailedAt: null, sourceFailures: 0 } as const;

/** Rules on services: predefined ones, the ones of presets, and own ones. */
@Injectable()
export class AlertRulesService {
  constructor(
    private readonly rules: AlertRulesRepository,
    private readonly presets: AlertPresetsRepository,
    private readonly services: AlertServicesRepository,
    private readonly agentSamples: NodeAgentMetricSamplesRepository,
    private readonly access: AlertAccessService,
    private readonly channels: AlertChannelsService,
    private readonly datasets: AlertDatasetsService,
    private readonly incidents: AlertIncidentsService,
    private readonly events: AlertEventsService,
  ) {}

  async overview(subscriptionId: string, itemId: string, actor: AlertActor): Promise<AlertServiceOverviewDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor);
    const { rows, declared } = await this.sync(context);
    const [assignments, visible, channels, hostMetrics] = await Promise.all([
      this.presets.findAssignments({ subscriptionItemId: itemId }),
      this.presets.findVisibleTo(context.ownerUserId),
      this.channels.listOf(context.ownerUserId),
      this.hostMetrics(itemId),
    ]);
    const presets = new Map(visible.map((preset) => [preset.id, preset]));
    const assigned = new Set(assignments.map((assignment) => assignment.presetId));

    return {
      subscriptionId,
      itemId,
      serviceName: context.serviceName,
      suspended: !!context.item.suspendedAt,
      rules: rows.map((row) => {
        const presetId = row.origin === 'preset' ? (row.originKey?.split(':')[0] ?? null) : null;

        return toRuleDto(row, presetId ? (presets.get(presetId)?.name ?? null) : originNameOf(row, declared), presetId);
      }),
      presets: assignments.flatMap((assignment) => {
        const preset = presets.get(assignment.presetId);

        return preset
          ? {
              presetId: preset.id,
              name: preset.name,
              provided: preset.userId === null,
              updateAvailable: assignment.appliedVersion !== preset.version,
              overrides: countOverrides(rows, preset.id),
            }
          : [];
      }),
      channels,
      availablePresets: visible
        .filter((preset) => !assigned.has(preset.id))
        .map((preset) => ({ id: preset.id, name: preset.name, provided: preset.userId === null })),
      hostMetrics,
      maxRules: alertMaxRules(),
    };
  }

  async datasetsOf(subscriptionId: string, itemId: string, actor: AlertActor): Promise<AlertDatasetDto[]> {
    return await this.datasets.catalog(await this.access.assertService(subscriptionId, itemId, actor));
  }

  /** Lines for charts and meters: enabled threshold rules. Empty without the add-on, so every service can ask. */
  async thresholds(subscriptionId: string, itemId: string, actor: AlertActor): Promise<AlertThresholdDto[]> {
    const context = await this.access.find(subscriptionId, itemId);

    if (!context || (actor.asAdmin !== true && context.ownerUserId !== actor.userId) || context.item.suspendedAt) {
      return [];
    }

    return (await this.sync(context)).rows.flatMap((row) =>
      row.enabled && row.condition.type === 'metric'
        ? {
            ruleId: row.id,
            name: row.name,
            nameDe: row.nameDe ?? null,
            severity: row.severity,
            dataset: row.condition.dataset,
            threshold: row.condition.threshold,
          }
        : [],
    );
  }

  async create(
    subscriptionId: string,
    itemId: string,
    dto: AlertRuleInputDto,
    actor: AlertActor,
  ): Promise<AlertRuleDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });

    await this.assertRoom(itemId, 1);

    const row = await this.rules.create({
      ...(await this.input(context.ownerUserId, dto)),
      userId: context.ownerUserId,
      subscriptionId,
      subscriptionItemId: itemId,
      origin: 'own',
      originKey: null,
      nameDe: null,
      enabled: dto.enabled ?? true,
    });

    await this.audit(row, actor, 'create');

    return toRuleDto(row, null, null);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    ruleId: string,
    dto: AlertRuleInputDto,
    actor: AlertActor,
  ): Promise<AlertRuleDto> {
    const { row, context } = await this.require(subscriptionId, itemId, ruleId, actor);

    assertOwn(row);
    await this.applyChange(row, {
      ...(await this.input(context.ownerUserId, dto)),
      ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
    });
    await this.audit(row, actor, 'update');

    return toRuleDto(row, null, null);
  }

  async remove(subscriptionId: string, itemId: string, ruleId: string, actor: AlertActor): Promise<void> {
    const { row } = await this.require(subscriptionId, itemId, ruleId, actor);

    assertOwn(row);
    await this.deleteRow(row);
    await this.audit(row, actor, 'delete');
  }

  /** On and off works for every rule; for predefined ones and rules of presets it is an override on this service. */
  async setEnabled(
    subscriptionId: string,
    itemId: string,
    ruleId: string,
    enabled: boolean,
    actor: AlertActor,
  ): Promise<AlertRuleDto> {
    const { row, context } = await this.require(subscriptionId, itemId, ruleId, actor);
    const original = await this.originalEnabled(row, context);

    await this.applyChange(row, { enabled, enabledOverride: original !== null && original !== enabled });
    await this.audit(row, actor, enabled ? 'enable' : 'disable');

    return await this.toDtoWithOrigin(row, context);
  }

  async mute(
    subscriptionId: string,
    itemId: string,
    ruleId: string,
    minutes: number | null,
    actor: AlertActor,
    now = new Date(),
  ): Promise<AlertRuleDto> {
    const { row, context } = await this.require(subscriptionId, itemId, ruleId, actor);

    row.mutedUntil = minutes === null ? null : new Date(now.getTime() + minutes * 60_000);
    await this.rules.update(row.id, { mutedUntil: row.mutedUntil });
    await this.audit(row, actor, minutes === null ? 'unmute' : 'mute');

    return await this.toDtoWithOrigin(row, context);
  }

  /**
   * Rules of the service with the predefined ones as declared now. Predefined rules of an add-on that is gone keep
   * their switch in the database, but are not listed and end their alert.
   */
  async sync(context: AlertServiceContext): Promise<{ rows: AlertRuleEntity[]; declared: AvailableDeclaredRule[] }> {
    const declared = this.datasets.declaredRules(context);
    const stored = await this.rules.findByItem(context.item.id);
    const rows: AlertRuleEntity[] = [];

    for (const entry of declared) {
      const data = {
        name: entry.rule.name.en,
        nameDe: entry.rule.name.de,
        severity: entry.rule.severity,
        condition: entry.rule.condition,
      };
      const enabled = entry.rule.enabledByDefault !== false;
      let row = stored.find((rule) => rule.origin === 'predefined' && rule.originKey === entry.originKey);

      if (!row) {
        try {
          row = await this.rules.create({
            ...data,
            userId: context.ownerUserId,
            subscriptionId: context.subscription.id,
            subscriptionItemId: context.item.id,
            origin: 'predefined',
            originKey: entry.originKey,
            channelIds: null,
            reminderMinutes: null,
            enabled,
          });
        } catch (error) {
          if (!isUniqueConstraintViolation(error)) throw error;

          // Created at the same time: listed next time.
          continue;
        }
      } else if (
        row.name !== data.name ||
        row.nameDe !== data.nameDe ||
        row.severity !== data.severity ||
        !sameCondition(row.condition, data.condition) ||
        (!row.enabledOverride && row.enabled !== enabled)
      ) {
        await this.applyChange(row, { ...data, ...(row.enabledOverride ? {} : { enabled }) });
      }

      rows.push(row);
    }

    for (const row of stored) {
      if (row.origin !== 'predefined') {
        rows.push(row);
      } else if (row.state !== 'ok' && !rows.includes(row)) {
        await this.reset(row, 'unavailable');
      }
    }

    return { rows, declared };
  }

  /** Changes a rule. A new condition or switching off ends the running alert. */
  async applyChange(row: AlertRuleEntity, changes: Partial<AlertRuleEntity>): Promise<void> {
    const conditionChanged = !!changes.condition && !sameCondition(changes.condition, row.condition);
    const switchedOff = changes.enabled === false && row.enabled;
    const data = {
      ...changes,
      ...(conditionChanged || switchedOff ? RESET_STATE : {}),
      ...(changes.condition && !sameSource(changes.condition, row.condition) ? RESET_SOURCE : {}),
    };

    await this.rules.update(row.id, data);
    Object.assign(row, data);

    if (conditionChanged || switchedOff) {
      await this.incidents.end(row, switchedOff ? 'rule_disabled' : 'rule_changed', new Date());
    }
  }

  async deleteRow(row: AlertRuleEntity): Promise<void> {
    await this.incidents.end(row, 'rule_deleted', new Date());
    await this.rules.delete(row.id);
  }

  async reset(row: AlertRuleEntity, reason: AlertEndReason): Promise<void> {
    await this.rules.update(row.id, RESET_STATE);
    Object.assign(row, RESET_STATE);
    await this.incidents.end(row, reason, new Date());
  }

  async assertRoom(itemId: string, wanted: number): Promise<void> {
    const max = alertMaxRules();

    if ((await this.rules.countConfigurable(itemId)) + wanted > max) {
      throw alertConflict('too_many_rules', `At most ${max} alerts are allowed on a service`);
    }
  }

  /** Name, severity, condition and receivers as stored. */
  async input(
    userId: string,
    dto: AlertRuleInputDto,
  ): Promise<Pick<AlertRuleEntity, 'name' | 'severity' | 'condition' | 'channelIds' | 'reminderMinutes'>> {
    return {
      name: normalizeAlertName(dto.name),
      severity: dto.severity,
      condition: normalizeAlertCondition(dto.condition),
      channelIds: await this.channels.assertChannels(userId, dto.channelIds),
      reminderMinutes: dto.reminderMinutes ?? null,
    };
  }

  private async require(
    subscriptionId: string,
    itemId: string,
    ruleId: string,
    actor: AlertActor,
  ): Promise<{ row: AlertRuleEntity; context: AlertServiceContext }> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });
    const row = await this.rules.findById(ruleId);

    if (!row || row.subscriptionItemId !== itemId) throw new NotFoundException('Alert not found');

    return { row, context };
  }

  /** Switch of the declaration or preset; null for own rules. */
  private async originalEnabled(row: AlertRuleEntity, context: AlertServiceContext): Promise<boolean | null> {
    if (row.origin === 'own') return null;

    if (row.origin === 'predefined') {
      const entry = this.datasets.declaredRules(context).find(({ originKey }) => originKey === row.originKey);

      return entry ? entry.rule.enabledByDefault !== false : null;
    }

    const [presetId, ruleId] = row.originKey?.split(':') ?? [];
    const preset = presetId ? await this.presets.findById(presetId) : null;

    // A rule that is no longer in the preset (update not confirmed yet) counts as changed.
    return preset?.rules.find((rule) => rule.id === ruleId)?.enabled ?? !row.enabled;
  }

  private async toDtoWithOrigin(row: AlertRuleEntity, context: AlertServiceContext): Promise<AlertRuleDto> {
    const presetId = row.origin === 'preset' ? (row.originKey?.split(':')[0] ?? null) : null;
    const name = presetId
      ? ((await this.presets.findById(presetId))?.name ?? null)
      : originNameOf(row, this.datasets.declaredRules(context));

    return toRuleDto(row, name, presetId);
  }

  private async hostMetrics(itemId: string): Promise<AlertServiceOverviewDto['hostMetrics']> {
    const to = new Date();
    const from = new Date(to.getTime() - HOST_METRICS_MAX_AGE_MS);
    const agent = (await this.agentSamples.findInRange(itemId, from, to)).at(-1);
    const own = (await this.services.findSamples(itemId, from, to)).at(-1);

    if (!agent && !own) return null;

    const agentIsNewer = !!agent && (!own || agent.collectedAt.getTime() >= own.collectedAt.getTime());

    return {
      source: agentIsNewer ? 'node-agent' : 'collected',
      lastCollectedAt: ((agentIsNewer ? agent : own) as { collectedAt: Date }).collectedAt.toISOString(),
    };
  }

  private async audit(row: AlertRuleEntity, actor: AlertActor, action: string): Promise<void> {
    await this.events.record(row.userId, actor, {
      resourceType: 'rule',
      action,
      resourceId: row.id,
      subscriptionId: row.subscriptionId,
      itemId: row.subscriptionItemId,
      context: { origin: row.origin, name: row.name },
    });
  }
}

export function countOverrides(rows: readonly AlertRuleEntity[], presetId: string): number {
  return rows.filter(
    (row) => row.origin === 'preset' && row.enabledOverride && row.originKey?.startsWith(`${presetId}:`),
  ).length;
}

function assertOwn(row: AlertRuleEntity): void {
  if (row.origin !== 'own') {
    throw alertConflict('rule_locked', 'This alert is predefined and can only be switched on or off');
  }
}

function originNameOf(row: AlertRuleEntity, declared: readonly AvailableDeclaredRule[]): string | null {
  return declared.find((entry) => entry.originKey === row.originKey)?.originName ?? null;
}

function toRuleDto(row: AlertRuleEntity, originName: string | null, presetId: string | null): AlertRuleDto {
  return {
    id: row.id,
    origin: row.origin,
    originName,
    presetId,
    name: row.name,
    nameDe: row.nameDe ?? null,
    severity: row.severity,
    condition: row.condition,
    unit: row.condition.type === 'metric' ? (signalUnit(row.condition.dataset) ?? row.unit ?? null) : null,
    channelIds: row.channelIds ?? null,
    reminderMinutes: row.reminderMinutes ?? null,
    enabled: row.enabled,
    enabledOverride: row.enabledOverride ?? false,
    mutedUntil: row.mutedUntil && row.mutedUntil.getTime() > Date.now() ? row.mutedUntil.toISOString() : null,
    state: row.state ?? 'ok',
    lastValue: row.lastValue ?? null,
    lastEvaluatedAt: row.lastEvaluatedAt?.toISOString() ?? null,
  };
}
