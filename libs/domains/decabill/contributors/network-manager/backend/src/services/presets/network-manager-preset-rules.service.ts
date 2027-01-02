import { sameRule } from '@decabill/network-manager-api';
import { Injectable } from '@nestjs/common';

import type { NetworkPresetIssue } from '../../constants/network-presets.constants';
import type { NetworkFirewallRuleDto } from '../../dto/network-overview.dto';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerRuleEntity } from '../../entities/network-manager-rule.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import { isFirewallPresetSpec } from '../../utils/presets/preset-specs.utils';

/** How the rules of presets and of the service belong together. */
@Injectable()
export class NetworkManagerPresetRulesService {
  constructor(
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
  ) {}

  /** Adds the preset of the rules that belong to one. */
  async addPresets(
    list: NetworkFirewallRuleDto[],
    rows: readonly NetworkManagerRuleEntity[],
  ): Promise<NetworkFirewallRuleDto[]> {
    const assigned = new Map(rows.flatMap((row) => (row.presetAssignmentId ? [[row.id, row] as const] : [])));

    if (assigned.size === 0) return list;

    const itemId = rows[0].itemId;
    const presets = new Map<string, { presetId: string; name: string }>();

    for (const assignment of await this.assignmentsRepository.listByItemId(itemId, 'firewall')) {
      const preset = await this.presetsRepository.findById(assignment.presetId);

      if (preset) presets.set(assignment.id, { presetId: preset.id, name: preset.name });
    }

    return list.map((rule) => {
      const row = assigned.get(rule.id);
      const preset = row?.presetAssignmentId ? presets.get(row.presetAssignmentId) : undefined;

      return row?.presetAssignmentId && preset
        ? {
            ...rule,
            preset: { ...preset, assignmentId: row.presetAssignmentId, ruleId: row.presetRuleId ?? null },
          }
        : rule;
    });
  }

  /** Preset of the service that contains the same rule and left it out as a duplicate. */
  async presetNeedingRule(
    itemId: string,
    row: Pick<NetworkManagerRuleEntity, 'spec'>,
    exceptAssignmentId?: string,
  ): Promise<{
    assignment: NetworkManagerPresetAssignmentEntity;
    ruleId: string;
    issues: NetworkPresetIssue[];
  } | null> {
    for (const assignment of await this.assignmentsRepository.listByItemId(itemId, 'firewall')) {
      if (assignment.id === exceptAssignmentId || !assignment.appliedSpec) continue;

      const rules = isFirewallPresetSpec(assignment.appliedSpec) ? assignment.appliedSpec.rules : [];
      const issue = assignment.issues.find(
        (candidate) =>
          candidate.code === 'duplicate' && rules.some((rule) => rule.id === candidate.ref && sameRule(rule, row.spec)),
      );

      if (issue) {
        return {
          assignment,
          ruleId: issue.ref,
          issues: assignment.issues.filter((candidate) => candidate !== issue),
        };
      }
    }

    return null;
  }
}
