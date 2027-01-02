import { NODE_AGENTS, type NodeAgentsApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { ALERT_SETTINGS } from '../constants/alert-manager.settings';
import type { AlertDatasetDto, AlertServiceOverviewDto, AlertThresholdDto } from '../dto/alert-manager.dto';
import { AlertHostSamplesRepository } from '../repositories/alert-host-samples.repository';
import { AlertPresetsRepository } from '../repositories/alert-presets.repository';
import type { AlertActor } from '../types/alert-access.types';
import { countOverrides, originNameOf, toAlertRuleDto } from '../utils/alert-rules.utils';

import { AlertAccessService } from './alert-access.service';
import { AlertChannelsService } from './alert-channels.service';
import { AlertDatasetsService } from './alert-datasets.service';
import { AlertRulesService } from './alert-rules.service';

const HOST_METRICS_MAX_AGE_MS = 3_600_000;

/** What customers see about the alerts of a service. */
@Injectable()
export class AlertOverviewService {
  constructor(
    private readonly presets: AlertPresetsRepository,
    private readonly samples: AlertHostSamplesRepository,
    @Inject(NODE_AGENTS) private readonly agents: NodeAgentsApi,
    private readonly access: AlertAccessService,
    private readonly channels: AlertChannelsService,
    private readonly datasets: AlertDatasetsService,
    private readonly rules: AlertRulesService,
    @Inject(ALERT_SETTINGS.token) private readonly settings: SettingsOf<typeof ALERT_SETTINGS>,
  ) {}

  async overview(subscriptionId: string, itemId: string, actor: AlertActor): Promise<AlertServiceOverviewDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor);
    const { rows, declared } = await this.rules.sync(context);
    const [assignments, visible, channels, hostMetrics] = await Promise.all([
      this.presets.listAssignments({ subscriptionItemId: itemId }),
      this.presets.listVisibleTo(context.ownerUserId),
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

        return toAlertRuleDto(
          row,
          presetId ? (presets.get(presetId)?.name ?? null) : originNameOf(row, declared),
          presetId,
        );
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
      maxRules: this.settings.maxRules,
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

    return (await this.rules.sync(context)).rows.flatMap((row) =>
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

  private async hostMetrics(itemId: string): Promise<AlertServiceOverviewDto['hostMetrics']> {
    const to = new Date();
    const from = new Date(to.getTime() - HOST_METRICS_MAX_AGE_MS);
    const agent = await this.agents.findLastReport(itemId, from, to);
    const own = (await this.samples.listInRange(itemId, from, to)).at(-1)?.collectedAt;

    if (!agent && !own) return null;

    const agentIsNewer = !!agent && (!own || agent.getTime() >= own.getTime());

    return {
      source: agentIsNewer ? 'node-agent' : 'collected',
      lastCollectedAt: ((agentIsNewer ? agent : own) as Date).toISOString(),
    };
  }
}
