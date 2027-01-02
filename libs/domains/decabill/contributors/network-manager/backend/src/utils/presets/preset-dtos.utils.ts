import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';

import type { NetworkPresetState } from '../../constants/network-presets.constants';
import type {
  NetworkPresetAssignmentDto,
  NetworkPresetDto,
  NetworkPresetRuleDto,
  NetworkServicePresetDto,
} from '../../dto/network-presets.dto';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import type { NetworkAccessOptions } from '../../types/network-manager.types';
import type { NetworkPresetRule, NetworkPresetSpec } from '../../types/network-presets.types';
import { formatRulePort } from '../firewall/protected-ports.utils';

import { isFirewallPresetSpec } from './preset-specs.utils';
import { pruneOverrides } from './presets.utils';

export function networkServiceName(item: ServiceRecord): string {
  return (item.displayName?.trim() || item.hostname?.trim() || item.subscription?.number || item.id).slice(0, 255);
}

export function toPresetDto(
  preset: NetworkManagerPresetEntity,
  actor: NetworkAccessOptions,
  assignments: readonly NetworkManagerPresetAssignmentEntity[],
): NetworkPresetDto {
  const count = (state: NetworkPresetState): number =>
    assignments.filter((assignment): boolean => assignment.state === state).length;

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
export function isStopped(assignment: NetworkManagerPresetAssignmentEntity): boolean {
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

export function toAssignmentDto(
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

export function toServicePresetDto(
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
