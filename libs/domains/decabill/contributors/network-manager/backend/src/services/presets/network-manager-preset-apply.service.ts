import { randomUUID } from 'node:crypto';

import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { EMPTY_PLAN } from '../../constants/network-changes.constants';
import { MAX_NETWORK_RULES_PER_ITEM } from '../../constants/network-manager.constants';
import type { NetworkPresetIssue } from '../../constants/network-presets.constants';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import type { NetworkManagerRuleEntity } from '../../entities/network-manager-rule.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../../repositories/network-manager-presets.repository';
import { NetworkManagerRulesRepository } from '../../repositories/network-manager-rules.repository';
import type { IpsSetupLimits } from '../../types/network-ips.types';
import type { NetworkAccessOptions } from '../../types/network-manager.types';
import type { NetworkFirewallPresetSpec } from '../../types/network-presets.types';
import { backendSupportsRule } from '../../utils/firewall/firewall-backends.utils';
import { ownedRuleCommands } from '../../utils/firewall/firewall-changes.utils';
import { protectedPorts, ruleBlocksProtectedPort } from '../../utils/firewall/protected-ports.utils';
import { isForeignKeyViolation } from '../../utils/network-errors.utils';
import { resolveRulesBackend } from '../../utils/network-rule-list.utils';
import { planPresetRules, presetRuleSpec } from '../../utils/presets/preset-plan.utils';
import { isFirewallPresetSpec } from '../../utils/presets/preset-specs.utils';
import { pruneOverrides } from '../../utils/presets/presets.utils';
import { NetworkManagerIpsPresetsService } from '../ips/network-manager-ips-presets.service';
import { NetworkManagerChangesService } from '../network-manager-changes.service';
import { NetworkManagerHostService } from '../network-manager-host.service';

import { NetworkManagerPresetRulesService } from './network-manager-preset-rules.service';

/** Puts one preset on one server through the change pipeline (confirmation and automatic rollback). */
@Injectable()
export class NetworkManagerPresetApplyService {
  constructor(
    private readonly changes: NetworkManagerChangesService,
    private readonly presetRules: NetworkManagerPresetRulesService,
    private readonly host: NetworkManagerHostService,
    private readonly ipsPresets: NetworkManagerIpsPresetsService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  /**
   * Applies the newest version of the preset, or (`keepVersion`, changed overrides only) the one the server has.
   * Access is checked by the caller. Throws when the change did not stay; the assignment is updated only on success.
   */
  async apply(
    assignment: NetworkManagerPresetAssignmentEntity,
    preset: NetworkManagerPresetEntity,
    options: NetworkAccessOptions,
    params: { overrides?: Record<string, boolean>; keepVersion?: boolean; limits?: IpsSetupLimits } = {},
  ): Promise<void> {
    const keep = !!params.keepVersion && !!assignment.appliedSpec && assignment.appliedVersion !== null;
    const spec = keep && assignment.appliedSpec ? assignment.appliedSpec : preset.spec;
    const version = keep && assignment.appliedVersion !== null ? assignment.appliedVersion : preset.version;
    const overrides = pruneOverrides(params.overrides ?? assignment.overrides, spec);
    const issues = isFirewallPresetSpec(spec)
      ? await this.applyRules(assignment, preset, spec, overrides, options)
      : await this.ipsPresets.applyPreset(assignment.subscriptionId, assignment.itemId, options, spec, overrides, {
          check: () => this.assertAssigned(assignment),
          ...(params.limits ? { limits: params.limits } : {}),
        });
    // The preset may have changed while the server was being changed.
    const current = (await this.presetsRepository.findById(preset.id))?.version ?? version;
    const outdated = Object.keys(overrides).length > 0 || keep ? 'update_available' : 'pending';

    await this.assignmentsRepository.update(assignment.id, {
      overrides,
      state: current === version ? 'sync' : outdated,
      appliedVersion: version,
      appliedSpec: spec,
      issues,
      error: null,
      appliedAt: new Date(),
    });
  }

  private async applyRules(
    assignment: NetworkManagerPresetAssignmentEntity,
    preset: NetworkManagerPresetEntity,
    spec: NetworkFirewallPresetSpec,
    overrides: Readonly<Record<string, boolean>>,
    options: NetworkAccessOptions,
  ): Promise<NetworkPresetIssue[]> {
    const { itemId, subscriptionId } = assignment;
    let issues: NetworkPresetIssue[] = [];
    const { status } = await this.changes.change(
      subscriptionId,
      itemId,
      options,
      async (_target, state) => {
        await this.assertAssigned(assignment);

        const rows = await this.rulesRepository.listByItemId(itemId);
        const backend = resolveRulesBackend(state, rows);

        if (!backend) throw new ConflictException('No firewall is installed on the server');

        const protectedList = protectedPorts(state, this.host.getAgentPort());
        const plan = planPresetRules({
          assignmentId: assignment.id,
          rules: spec.rules,
          overrides,
          rows,
          backend,
          limit: MAX_NETWORK_RULES_PER_ITEM,
          check: (rule) => {
            if (rule.inInterface && !state.interfaces.some((iface) => iface.name === rule.inInterface)) {
              return 'interface_missing';
            }

            if (backendSupportsRule(backend, rule)) return 'unsupported';

            return ruleBlocksProtectedPort(rule, protectedList, state.primaryInterface) ? 'protected_port' : null;
          },
        });

        issues = plan.issues;

        const added = plan.added.map((rule) =>
          this.rulesRepository.build({
            id: randomUUID(),
            subscriptionId,
            itemId,
            backend,
            spec: presetRuleSpec(rule),
            presetAssignmentId: assignment.id,
            presetRuleId: rule.id,
          }),
        );
        const { handedOver, removed } = await this.handOver(
          itemId,
          assignment.id,
          plan.removed,
          new Set(plan.added.map((rule) => rule.id)),
        );

        if (added.length === 0 && plan.removed.length === 0) return { ...EMPTY_PLAN, noop: true };

        const kept = rows.filter((row) => !removed.includes(row) && row.backend === backend);
        const inEffect = backend === state.activeBackend;
        const commands = ownedRuleCommands({
          backend,
          inEffect,
          kept,
          added,
          removed: removed.filter((row) => row.backend === backend),
          protectedList,
        });

        return {
          kind: 'firewall_preset.apply',
          details: {
            presetId: preset.id,
            preset: preset.name,
            backend,
            inEffect,
            rulesAdded: added.length,
            rulesRemoved: removed.length,
          },
          files: commands.files,
          apply: commands.apply.join('\n'),
          rollback: commands.rollback.join('\n'),
          ...(commands.files.length === 0 && commands.apply.length === 0 ? { localOnly: true } : {}),
          audit: { action: 'apply', resourceType: 'firewall_preset', resourceId: preset.id },
          onApplied: async () => {
            await this.rulesRepository.deleteByIds(removed.map((row) => row.id));
            await this.saveRules(assignment, added);

            for (const heir of handedOver) {
              await this.rulesRepository.setPreset(heir.rowId, {
                assignmentId: heir.assignmentId,
                ruleId: heir.ruleId,
              });
              await this.assignmentsRepository.update(heir.assignmentId, { issues: heir.issues });
            }
          },
        };
      },
      'internal',
    );

    if (status !== 'applied') throw new ConflictException('The change was not confirmed and is rolled back');

    return issues;
  }

  /** Under the change lock: the preset may have been removed from the service while the change was waiting. */
  private async assertAssigned(assignment: NetworkManagerPresetAssignmentEntity): Promise<void> {
    if (!(await this.assignmentsRepository.findByIdAndItemId(assignment.id, assignment.itemId))) {
      throw new NotFoundException('Preset not found on this service');
    }
  }

  /**
   * The rules are on the server now, so they are always recorded: as own rules of the service when the assignment went
   * meanwhile (the add-on was removed, or another API replica detached the preset).
   */
  private async saveRules(
    assignment: NetworkManagerPresetAssignmentEntity,
    added: NetworkManagerRuleEntity[],
  ): Promise<void> {
    try {
      await this.assertAssigned(assignment);
      await this.rulesRepository.saveInOrder(added);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundException) && !isForeignKeyViolation(error)) throw error;

      await this.rulesRepository.saveInOrder(
        added.map((rule) => Object.assign(rule, { presetAssignmentId: null, presetRuleId: null })),
      );
    }
  }

  /** Rules that go but are part of another preset of the service (left out there as duplicates) move to that one. */
  private async handOver(
    itemId: string,
    assignmentId: string,
    rows: readonly NetworkManagerRuleEntity[],
    /** Rules that are only written again (they stay in this preset). */
    rewritten: ReadonlySet<string>,
  ): Promise<{
    handedOver: { rowId: string; assignmentId: string; ruleId: string; issues: NetworkPresetIssue[] }[];
    removed: NetworkManagerRuleEntity[];
  }> {
    const handedOver = new Map<string, { rowId: string; assignmentId: string; ruleId: string }>();
    const issues = new Map<string, NetworkPresetIssue[]>();

    for (const row of rows) {
      if (row.presetRuleId && rewritten.has(row.presetRuleId)) continue;

      const heir = await this.presetRules.presetNeedingRule(itemId, row, assignmentId);

      if (!heir) continue;

      handedOver.set(row.id, { rowId: row.id, assignmentId: heir.assignment.id, ruleId: heir.ruleId });
      issues.set(
        heir.assignment.id,
        (issues.get(heir.assignment.id) ?? heir.assignment.issues).filter((issue) => issue.ref !== heir.ruleId),
      );
    }

    return {
      handedOver: [...handedOver.values()].map((entry) => ({ ...entry, issues: issues.get(entry.assignmentId) ?? [] })),
      removed: rows.filter((row) => !handedOver.has(row.id)),
    };
  }
}
