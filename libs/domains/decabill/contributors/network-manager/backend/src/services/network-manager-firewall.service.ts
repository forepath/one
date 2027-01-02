import { randomUUID } from 'node:crypto';

import {
  isValidationError,
  type NetworkChangeFile,
  type NetworkFirewallBackend,
  type NetworkFirewallRuleSpec,
  normalizeFirewallRule,
  sameRule,
} from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { MAX_NETWORK_RULES_PER_ITEM } from '../constants/network-manager.constants';
import type { NetworkFirewallEnableDto, NetworkFirewallRuleCreateDto } from '../dto/network-firewall.dto';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import type { NetworkAccessOptions, NetworkTarget } from '../types/network-manager.types';
import {
  backendSupportsRule,
  buildFirewallDisableCommands,
  buildFirewallEnableCommands,
  buildNativeRuleCommands,
} from '../utils/firewall/firewall-backends.utils';
import { allowPortSpec, nftFile, ruleChange, stagedRuleChange } from '../utils/firewall/firewall-changes.utils';
import { protectedPorts, ruleBlocksProtectedPort } from '../utils/firewall/protected-ports.utils';
import { unwrap } from '../utils/network-errors.utils';
import { resolveRulesBackend } from '../utils/network-rule-list.utils';
import { serviceIds } from '../utils/network-service.utils';
import { firewallFile } from '../utils/network-state-file.utils';

import { NetworkManagerAccessService } from './network-manager-access.service';
import { NetworkManagerChangesService } from './network-manager-changes.service';
import { NetworkManagerHostService } from './network-manager-host.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';
import { NetworkManagerPresetRulesService } from './presets/network-manager-preset-rules.service';

/**
 * Firewall of a server (ufw, firewalld or the Decabill nftables table). SSH and the node agent port can never be blocked.
 */
@Injectable()
export class NetworkManagerFirewallService {
  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly owners: NetworkManagerOwnersService,
    private readonly changes: NetworkManagerChangesService,
    private readonly host: NetworkManagerHostService,
    private readonly presetRules: NetworkManagerPresetRulesService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  async enableFirewall(
    subscriptionId: string,
    itemId: string,
    dto: NetworkFirewallEnableDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (state.activeBackend) {
        throw new ConflictException('A firewall is already active');
      }

      // The backend that already holds rules added while the firewall was off (they stay and take effect), else the
      // distribution default.
      const backend = resolveRulesBackend(state, await this.rulesRepository.listByItemId(itemId));

      if (!backend) {
        throw new ConflictException('The firewall tooling is not installed');
      }

      const agentPort = this.host.getAgentPort();
      const protectedList = protectedPorts(state, agentPort);
      const existing = (await this.rulesRepository.listByItemId(itemId)).filter((row) => row.backend === backend);
      const newRows: NetworkManagerRuleEntity[] = [];
      const covered = (spec: NetworkFirewallRuleSpec): boolean =>
        [...existing, ...newRows].some((row) => sameRule(row.spec, spec));

      // nftables: the Decabill table always accepts the protected ports first (no rule rows needed).
      for (const port of backend === 'nftables' ? [] : protectedList) {
        const spec = allowPortSpec(
          port,
          'tcp',
          port === agentPort && !state.sshPorts.includes(port) ? 'Node agent' : 'SSH',
        );

        if (!covered(spec)) {
          newRows.push(this.buildRule(target, backend, spec, true));
        }
      }

      for (const requested of dto.ports ?? []) {
        const spec = normalizeFirewallRule({
          action: 'allow',
          protocol: requested.protocol,
          port: String(requested.port),
        });

        if (isValidationError(spec)) throw new BadRequestException(spec.error);

        if (!covered(spec.value)) newRows.push(this.buildRule(target, backend, spec.value, false));
      }

      if (existing.length + newRows.length > MAX_NETWORK_RULES_PER_ITEM) {
        throw new BadRequestException(`At most ${MAX_NETWORK_RULES_PER_ITEM} firewall rules per service`);
      }

      const files: NetworkChangeFile[] = [];
      let ruleCommands: string[] = [];

      if (backend === 'nftables') {
        files.push(firewallFile(nftFile([...existing, ...newRows], protectedList)));
      } else {
        ruleCommands = newRows.map((row) => buildNativeRuleCommands(backend, row.spec, row.id).add);
      }

      const commands = buildFirewallEnableCommands({ backend, ruleCommands });

      return {
        kind: 'firewall.enable',
        details: { backend, ports: newRows.map((row) => row.spec.portFrom) },
        files,
        apply: commands.apply,
        rollback: commands.rollback,
        audit: { action: 'enable', resourceType: 'firewall', resourceId: backend },
        onApplied: async () => {
          await this.rulesRepository.saveMany(newRows);
        },
      };
    });
  }

  async disableFirewall(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const backend = state.activeBackend;

      if (!backend) {
        throw new ConflictException('No firewall is active');
      }

      const commands = buildFirewallDisableCommands(backend);

      return {
        kind: 'firewall.disable',
        details: { backend },
        files: [],
        apply: commands.apply,
        rollback: commands.rollback,
        audit: { action: 'disable', resourceType: 'firewall', resourceId: backend },
      };
    });
  }

  async createRule(
    subscriptionId: string,
    itemId: string,
    dto: NetworkFirewallRuleCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeFirewallRule(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (spec.inInterface && !state.interfaces.some((candidate) => candidate.name === spec.inInterface)) {
        throw new BadRequestException('Unknown interface');
      }

      const backend = resolveRulesBackend(state, await this.rulesRepository.listByItemId(itemId));

      if (!backend) {
        throw new ConflictException('No firewall is installed on the server');
      }

      // A firewall that is off stores the rule (no effect on connectivity yet): no rollback timer needed.
      const inEffect = backend === state.activeBackend;
      const unsupported = backendSupportsRule(backend, spec);

      if (unsupported) throw new BadRequestException(unsupported);

      const protectedList = protectedPorts(state, this.host.getAgentPort());

      if (ruleBlocksProtectedPort(spec, protectedList, state.primaryInterface)) {
        throw new BadRequestException(
          `This rule would block a protected port (${protectedList.join(', ')}): SSH and the node agent must stay reachable`,
        );
      }

      const existing = await this.rulesRepository.listByItemId(itemId);

      if (existing.length >= MAX_NETWORK_RULES_PER_ITEM) {
        throw new BadRequestException(`At most ${MAX_NETWORK_RULES_PER_ITEM} firewall rules per service`);
      }

      if (existing.some((row) => row.backend === backend && sameRule(row.spec, spec))) {
        throw new ConflictException('This rule exists already');
      }

      const row = this.buildRule(target, backend, spec, false);
      const others = existing.filter((candidate) => candidate.backend === backend);
      const change = inEffect
        ? ruleChange(backend, row, others, protectedList, 'add')
        : stagedRuleChange(backend, row, others, protectedList, 'add');

      return {
        kind: 'firewall_rule.create',
        details: { ruleId: row.id, backend, inEffect },
        ...change,
        audit: { action: 'create', resourceType: 'firewall_rule', resourceId: row.id },
        onApplied: async () => {
          await this.rulesRepository.saveMany([row]);
          this.access.publishToOwner(target, 'firewall_rule.created', { ruleId: row.id, backend });
        },
      };
    });
  }

  async deleteRule(
    subscriptionId: string,
    itemId: string,
    ruleId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      const row = await this.rulesRepository.findByIdAndItemId(ruleId, itemId);

      if (!row) {
        throw new NotFoundException('Firewall rule not found');
      }

      if (row.isProtected) {
        throw new BadRequestException('This rule keeps SSH or the node agent reachable and cannot be removed');
      }

      this.owners.assertNotOwned(row.ownerModule);

      if (row.presetAssignmentId) {
        throw new BadRequestException('This rule belongs to a preset: switch it off in the preset of this service');
      }

      const backend = row.backend as NetworkFirewallBackend;
      const heir = await this.presetRules.presetNeedingRule(itemId, row);

      if (heir) {
        // A preset of the service contains the same rule (reported as a duplicate): the preset takes it over.
        return {
          kind: 'firewall_rule.delete',
          details: { ruleId: row.id, backend, hostChanged: false, presetId: heir.assignment.presetId },
          localOnly: true,
          files: [],
          apply: '',
          rollback: '',
          audit: { action: 'delete', resourceType: 'firewall_rule', resourceId: row.id },
          onApplied: async () => {
            await this.rulesRepository.setPreset(row.id, { assignmentId: heir.assignment.id, ruleId: heir.ruleId });
            await this.assignmentsRepository.update(heir.assignment.id, { issues: heir.issues });
          },
        };
      }

      const onApplied = async (): Promise<void> => {
        await this.rulesRepository.deleteById(row.id);
        this.access.publishToOwner(target, 'firewall_rule.deleted', { ruleId: row.id, backend });
      };

      if (state.activeBackend !== backend) {
        const remaining = (await this.rulesRepository.listByItemId(itemId)).filter(
          (candidate) => candidate.backend === backend && candidate.id !== row.id,
        );

        if (state.backends.some((candidate) => candidate.name === backend)) {
          // Firewall off: remove the stored rule (no effect on connectivity, no rollback timer).
          return {
            kind: 'firewall_rule.delete',
            details: { ruleId: row.id, backend, inEffect: false },
            ...stagedRuleChange(backend, row, remaining, protectedPorts(state, this.host.getAgentPort()), 'remove'),
            audit: { action: 'delete', resourceType: 'firewall_rule', resourceId: row.id },
            onApplied,
          };
        }

        // Firewall tool no longer installed: Decabill forgets the rule; nothing on the host to change.
        return {
          kind: 'firewall_rule.delete',
          details: { ruleId: row.id, backend, hostChanged: false },
          localOnly: true,
          files: [],
          apply: '',
          rollback: '',
          audit: { action: 'delete', resourceType: 'firewall_rule', resourceId: row.id },
          onApplied,
        };
      }

      const remaining = (await this.rulesRepository.listByItemId(itemId)).filter(
        (candidate) => candidate.backend === backend && candidate.id !== row.id,
      );
      const change = ruleChange(backend, row, remaining, protectedPorts(state, this.host.getAgentPort()), 'remove');

      return {
        kind: 'firewall_rule.delete',
        details: { ruleId: row.id, backend },
        ...change,
        audit: { action: 'delete', resourceType: 'firewall_rule', resourceId: row.id },
        onApplied,
      };
    });
  }

  private buildRule(
    target: NetworkTarget,
    backend: NetworkFirewallBackend,
    spec: NetworkFirewallRuleSpec,
    isProtected: boolean,
  ): NetworkManagerRuleEntity {
    return this.rulesRepository.build({ ...serviceIds(target), backend, spec, isProtected, id: randomUUID() });
  }
}
