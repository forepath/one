import type { AlertRuleDto } from '../dto/alert-manager.dto';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import type { AvailableDeclaredRule } from '../types/alert-readings.types';

import { signalUnit } from './alert-condition.utils';
import { alertConflict } from './alert-errors.utils';

/** How many rules of a preset were switched on or off on the service itself. */
export function countOverrides(rows: readonly AlertRuleEntity[], presetId: string): number {
  return rows.filter(
    (row) => row.origin === 'preset' && row.enabledOverride && row.originKey?.startsWith(`${presetId}:`),
  ).length;
}

/** Predefined rules and the ones of presets cannot be changed here (409 `rule_locked`). */
export function assertOwnRule(row: AlertRuleEntity): void {
  if (row.origin !== 'own') {
    throw alertConflict('rule_locked', 'This alert is predefined and can only be switched on or off');
  }
}

/** Name of the add-on or provider that predefines the rule. */
export function originNameOf(row: AlertRuleEntity, declared: readonly AvailableDeclaredRule[]): string | null {
  return declared.find((entry) => entry.originKey === row.originKey)?.originName ?? null;
}

/** A rule as the console shows it. */
export function toAlertRuleDto(row: AlertRuleEntity, originName: string | null, presetId: string | null): AlertRuleDto {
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
