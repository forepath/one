import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { nodeAgentListenPort } from '../../../node-agents/node-agent.settings';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { ServicePlansRepository } from '../../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService, type AddonReadiness } from '../../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  DEFAULT_NETWORK_ROLLBACK_SECONDS,
  MAX_NETWORK_ENTRIES_PER_ITEM,
  MAX_NETWORK_ROLLBACK_SECONDS,
  MAX_NETWORK_RULES_PER_ITEM,
  MIN_NETWORK_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS,
  NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS,
  NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION,
  NETWORK_MANAGER_MODULE_KEY,
  NETWORK_CHANGE_RUNNING_CODE,
  NETWORK_TOOLING_MISSING_CODE,
  type NetworkFirewallBackend,
} from '../constants/network-manager.constants';
import type { NetworkPresetIssue } from '../constants/network-presets.constants';
import type {
  NetworkAddressCreateDto,
  NetworkBondCreateDto,
  NetworkBondUpdateDto,
  NetworkChangeResultDto,
  NetworkFirewallEnableDto,
  NetworkFirewallRuleCreateDto,
  NetworkFirewallRuleDto,
  NetworkForwardingDto,
  NetworkLinkStateDto,
  NetworkManagerOverviewDto,
  NetworkMasqueradeCreateDto,
  NetworkRouteCreateDto,
  NetworkVlanCreateDto,
  NetworkVlanUpdateDto,
} from '../dto/network-manager.dto';
import type { NetworkManagerChangeStatus } from '../entities/network-manager-change.entity';
import type { NetworkManagerEntryEntity, NetworkManagerEntryKind } from '../entities/network-manager-entry.entity';
import type { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import { NetworkManagerIpsRepository } from '../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetsRepository } from '../repositories/network-manager-presets.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from '../repositories/network-manager-summaries.repository';
import { effectiveIpsConfig, type NetworkIpsConfig } from '../utils/network-ips-config.utils';
import {
  BOND_MEMBER_INTERFACE_KINDS,
  ETHERNET_INTERFACE_KINDS,
  interfaceKind,
} from '../utils/network-manager-detect.utils';
import {
  backendSupportsRule,
  buildNativeRuleCommands,
  buildFirewalldOfflineAddCommand,
  buildFirewalldOfflineDeleteCommand,
  buildNftFirewallFile,
  buildFirewalldAddCommand,
  buildFirewalldDeleteCommand,
  buildUfwAddCommand,
  buildUfwDeleteCommand,
} from '../utils/network-manager-firewall.utils';
import { resolveNetworkInterfaceOwner, type NetworkRowOwner } from '../utils/network-manager-interface-owners.utils';
import {
  buildBondList,
  buildFirewallRuleList,
  buildForwardingOwners,
  resolveRulesBackend,
  buildInterfaceList,
  buildMasqueradeList,
  buildRouteList,
  buildVlanList,
  collectStateEntries,
  resolveRouteOwner,
  routeDestination,
  withProviderPrivateIp,
  type ManagedEntryRow,
  type ManagedRuleRow,
  type NetworkHostState,
} from '../utils/network-manager-overview.utils';
import {
  NETWORK_APPLY_COMMAND,
  applyProgramUpgradeCommand,
  validateOwnedChangeFile,
  NFT_RELOAD_COMMAND,
  addressDeleteCommand,
  buildFirewallDisableCommands,
  buildFirewallEnableCommands,
  firewallFile,
  forwardingCommand,
  linkStateCommand,
  networkStateFile,
  routeDeleteCommand,
  type NetworkChangeFile,
} from '../utils/network-manager-scripts.utils';
import {
  isValidationError,
  normalizeAddress,
  normalizeBond,
  normalizeFirewallRule,
  normalizeVlan,
  normalizeMasquerade,
  normalizeRoute,
  ruleBlocksProtectedPort,
  validateInterfaceName,
  type NetworkBondSpec,
  type NetworkFirewallRuleInput,
  type NetworkFirewallRuleSpec,
  type NetworkVlanSpec,
  type ValidationResult,
} from '../utils/network-manager-validation.utils';
import { isFirewallPresetSpec, sameRule } from '../utils/network-presets.utils';

import { NetworkManagerHostService, type NetworkHostChangeOutcome } from './network-manager-host.service';

/**
 * A `pending` change older than this has lost its request (API restart between apply and confirmation): longer than
 * apply (3 min) + confirmation (90 s) + the longest rollback window (600 s).
 */
const OPEN_CHANGE_GRACE_MS = 15 * 60_000;

/** Part of the module API (Interconnect compares its rules with it). */
export { sameRule };

export interface NetworkAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

/** Access-checked service of one request. */
export interface NetworkTarget {
  item: SubscriptionItemEntity;
  ownerUserId: string;
  moduleRow: SubscriptionAddonEntity;
}

/** Live readiness result cache (a dependent polls the readiness while the tooling installs). */
const READINESS_CACHE_MS = 60_000;
/** Owned change kinds (`interconnect.member.join`): history and audit only. */
const OWNED_KIND_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
const OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

/** Module that owns rows of an owned change and the reference of the change (e.g. a member or link id). */
export interface NetworkOwner {
  module: string;
  ref: string;
}

/** Owned firewall rule: unified rule input (module scope) with an optional per-row reference (default owner.ref). */
export interface NetworkOwnedRuleInput extends NetworkFirewallRuleInput {
  ref?: string;
}

/** Owned network entry (address, route, forwarding `{ family }`, masquerade) with an optional per-row reference. */
export interface NetworkOwnedEntryInput {
  kind: NetworkManagerEntryKind;
  spec: Record<string, unknown>;
  ref?: string;
}

/** One change of an owning module (see {@link NetworkManagerService.applyOwnedChange}). */
export interface NetworkOwnedChangePlan {
  /** Change kind for the history (`interconnect.member.join`). */
  kind: string;
  details?: Record<string, unknown>;
  addRules?: NetworkOwnedRuleInput[];
  /** Owned rules of these references go. */
  removeRuleRefs?: string[];
  addEntries?: NetworkOwnedEntryInput[];
  /** Owned entries of these references go. */
  removeEntryRefs?: string[];
  /** Owner files (below /etc/decabill or /etc/frr, never Network Manager files), written with the change. */
  files?: NetworkChangeFile[];
  /** Owner commands after Network Manager's commands (trusted module code: values must be validated by the owner). */
  apply?: string;
  /** Owner rollback commands (run after the files were restored, before Network Manager's rollback commands). */
  rollback?: string;
  /**
   * The owner files carry secrets relayed once (pre-shared keys, passwords): the node agent never keeps the change
   * script after the run (NodeExecOptions.sensitive); file contents never reach the history or the audit trail.
   */
  sensitive?: boolean;
  actorUserId?: string;
  asAdmin?: boolean;
}

export interface NetworkOwnedRuleRow {
  id: string;
  ref: string | null;
  backend: string;
  spec: NetworkFirewallRuleSpec;
}

export interface NetworkOwnedEntryRow {
  id: string;
  ref: string | null;
  kind: NetworkManagerEntryKind;
  spec: Record<string, unknown>;
}

/** Catalog add-on settings of the module (admin defaults only; order-time values are never trusted). */
export interface NetworkManagerAddonConfig {
  customerAccess: 'read' | 'write';
  rollbackSeconds: number;
  uninstallOnDeactivation: boolean;
}

export function resolveNetworkManagerConfig(
  defaults: Record<string, string> | null | undefined,
): NetworkManagerAddonConfig {
  const values = defaults ?? {};
  const access = values[NETWORK_MANAGER_CONFIG_CUSTOMER_ACCESS]?.trim().toLowerCase();
  const seconds = Number.parseInt(values[NETWORK_MANAGER_CONFIG_ROLLBACK_SECONDS] ?? '', 10);

  return {
    customerAccess: access === 'read' ? 'read' : 'write',
    rollbackSeconds: Number.isFinite(seconds)
      ? Math.min(MAX_NETWORK_ROLLBACK_SECONDS, Math.max(MIN_NETWORK_ROLLBACK_SECONDS, seconds))
      : DEFAULT_NETWORK_ROLLBACK_SECONDS,
    uninstallOnDeactivation: ['true', '1', 'yes'].includes(
      values[NETWORK_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION]?.trim().toLowerCase() ?? '',
    ),
  };
}

/** Longest time between recording a change and its outcome; older open changes lost their process. */
const RUNNING_CHANGE_MS = 5 * 60_000;
/** An unconfirmed change is rolled back by the server within ten minutes at most. */
const PENDING_ROLLBACK_MS = 15 * 60_000;

/**
 * Network Manager of a service: firewall (ufw, firewalld or the Decabill nftables table), interfaces and addresses,
 * routes, forwarding and NAT. Every write is a commit-confirm change: it is rolled back on the host by itself unless
 * Decabill can reach the server again afterwards. SSH and the node agent port can never be blocked.
 */
@Injectable()
export class NetworkManagerService {
  private readonly logger = new Logger(NetworkManagerService.name);
  /** Live readiness checks of services whose cached summary is not ready yet (short-lived, per process). */
  private readonly readinessCache = new Map<string, { value: AddonReadiness; expiresAt: number }>();

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly host: NetworkManagerHostService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
    private readonly changesRepository: NetworkManagerChangesRepository,
    private readonly summariesRepository: NetworkManagerSummariesRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
    private readonly presetsRepository: NetworkManagerPresetsRepository,
    private readonly ipsRepository: NetworkManagerIpsRepository,
  ) {}

  // ---- read ----

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkManagerOverviewDto> {
    const target = await this.resolveTarget(subscriptionId, itemId, options);
    let state: NetworkHostState;

    try {
      state = await this.host.detect(target.item);
    } catch (error: unknown) {
      await this.publishCollectionFailed(subscriptionId, itemId, error);
      throw new ConflictException('Network information is not available right now');
    }

    await this.reconcilePendingChanges(target.item, state);

    const config = resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues);
    const [rules, entries, changes, ips, ipsAssignments] = await Promise.all([
      this.rulesRepository.findByItemId(itemId),
      this.entriesRepository.findByItemId(itemId),
      this.changesRepository.findRecentByItemId(itemId),
      this.ipsRepository.findByItemId(itemId),
      this.assignmentsRepository.findByItemId(itemId, 'ips'),
    ]);
    const agentPort = nodeAgentListenPort();
    const rulesBackend = resolveRulesBackend(state, rules);
    const firewallRules = await this.withPresets(
      buildFirewallRuleList(state, this.ruleRows(rules), rulesBackend),
      rules,
    );
    const entryRows = this.entryRows(entries);

    await this.persistSummary(target.item, state, firewallRules.length);

    return {
      collectedAt: new Date().toISOString(),
      toolingInstalled: state.toolingInstalled,
      toolingBusy: this.host.isToolingBusy(itemId),
      readOnly: !options.asAdmin && config.customerAccess === 'read',
      rollbackSeconds: config.rollbackSeconds,
      sshPorts: state.sshPorts,
      agentPort,
      protectedPorts: protectedPorts(state, agentPort),
      dockerDetected: state.dockerDetected,
      os: state.os,
      firewall: {
        active: state.activeBackend,
        rulesBackend,
        defaultBackend: state.defaultBackend,
        backends: state.backends,
        defaultIncomingPolicy:
          state.activeBackend === 'ufw'
            ? state.ufwDefaultIncoming
            : state.activeBackend === 'firewalld'
              ? (state.firewalld?.target ?? 'default')
              : state.activeBackend === 'nftables'
                ? 'drop'
                : null,
        rules: firewallRules,
        nftTables: state.nftTables,
      },
      ips: { status: ips?.status ?? 'off', mode: assignedIpsMode(ipsAssignments) ?? ips?.config.mode ?? 'detect' },
      networkStack: state.networkStack,
      primaryInterface: state.primaryInterface,
      interfaces: buildInterfaceList(state, entryRows),
      bonds: buildBondList(state, entryRows),
      vlans: buildVlanList(state, entryRows),
      routes: buildRouteList(state, entryRows),
      policyRules: state.policyRules,
      forwarding: state.forwarding,
      forwardingOwners: buildForwardingOwners(entryRows),
      masquerades: buildMasqueradeList(entryRows),
      listeningPorts: state.listeningPorts,
      changes: changes.map((change) => ({
        id: change.id,
        kind: change.kind,
        status: change.status,
        details: change.details,
        error: change.error,
        createdAt: change.createdAt.toISOString(),
        confirmedAt: change.confirmedAt ? change.confirmedAt.toISOString() : null,
      })),
    };
  }

  // ---- tooling ----

  async installTooling(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<{ started: boolean }> {
    const target = await this.resolveWriteTarget(subscriptionId, itemId, options);
    const started = this.host.startTooling(target.item, 'install', (error) =>
      this.publishCollectionFailed(subscriptionId, itemId, error),
    );

    if (started) {
      await this.recordAction(target, options, { action: 'install', resourceType: 'tooling', resourceId: itemId });
    }

    return { started };
  }

  // ---- firewall ----

  async enableFirewall(
    subscriptionId: string,
    itemId: string,
    dto: NetworkFirewallEnableDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (state.activeBackend) {
        throw new ConflictException('A firewall is already active');
      }

      // The backend that already holds rules added while the firewall was off (they stay and take effect), else the
      // distribution default.
      const backend = resolveRulesBackend(state, await this.rulesRepository.findByItemId(itemId));

      if (!backend) {
        throw new ConflictException('The firewall tooling is not installed');
      }

      const agentPort = nodeAgentListenPort();
      const protectedList = protectedPorts(state, agentPort);
      const existing = (await this.rulesRepository.findByItemId(itemId)).filter((row) => row.backend === backend);
      const newRows: NetworkManagerRuleEntity[] = [];
      const covered = (spec: NetworkFirewallRuleSpec) =>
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
        files.push(firewallFile(this.nftFile([...existing, ...newRows], protectedList)));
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
    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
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

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (spec.inInterface && !state.interfaces.some((candidate) => candidate.name === spec.inInterface)) {
        throw new BadRequestException('Unknown interface');
      }

      const backend = resolveRulesBackend(state, await this.rulesRepository.findByItemId(itemId));

      if (!backend) {
        throw new ConflictException('No firewall is installed on the server');
      }

      // A firewall that is off stores the rule (no effect on connectivity yet): no rollback timer needed.
      const inEffect = backend === state.activeBackend;
      const unsupported = backendSupportsRule(backend, spec);

      if (unsupported) throw new BadRequestException(unsupported);

      const protectedList = protectedPorts(state, nodeAgentListenPort());

      if (ruleBlocksProtectedPort(spec, protectedList, state.primaryInterface)) {
        throw new BadRequestException(
          `This rule would block a protected port (${protectedList.join(', ')}): SSH and the node agent must stay reachable`,
        );
      }

      const existing = await this.rulesRepository.findByItemId(itemId);

      if (existing.length >= MAX_NETWORK_RULES_PER_ITEM) {
        throw new BadRequestException(`At most ${MAX_NETWORK_RULES_PER_ITEM} firewall rules per service`);
      }

      if (existing.some((row) => row.backend === backend && sameRule(row.spec, spec))) {
        throw new ConflictException('This rule exists already');
      }

      const row = this.buildRule(target, backend, spec, false);
      const others = existing.filter((candidate) => candidate.backend === backend);
      const change = inEffect
        ? this.ruleChange(backend, row, others, protectedList, 'add')
        : this.stagedRuleChange(backend, row, others, protectedList, 'add');

      return {
        kind: 'firewall_rule.create',
        details: { ruleId: row.id, backend, inEffect },
        ...change,
        audit: { action: 'create', resourceType: 'firewall_rule', resourceId: row.id },
        onApplied: async () => {
          await this.rulesRepository.saveMany([row]);
          this.publishOwner(target, 'firewall_rule.created', { ruleId: row.id, backend });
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
    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      const row = await this.rulesRepository.findByIdAndItemId(ruleId, itemId);

      if (!row) {
        throw new NotFoundException('Firewall rule not found');
      }

      if (row.isProtected) {
        throw new BadRequestException('This rule keeps SSH or the node agent reachable and cannot be removed');
      }

      this.assertNotOwned(row.ownerModule);

      if (row.presetAssignmentId) {
        throw new BadRequestException('This rule belongs to a preset: switch it off in the preset of this service');
      }

      const backend = row.backend as NetworkFirewallBackend;
      const heir = await this.presetNeedingRule(itemId, row);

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

      const onApplied = async () => {
        await this.rulesRepository.deleteById(row.id);
        this.publishOwner(target, 'firewall_rule.deleted', { ruleId: row.id, backend });
      };

      if (state.activeBackend !== backend) {
        const remaining = (await this.rulesRepository.findByItemId(itemId)).filter(
          (candidate) => candidate.backend === backend && candidate.id !== row.id,
        );

        if (state.backends.some((candidate) => candidate.name === backend)) {
          // Firewall off: remove the stored rule (no effect on connectivity, no rollback timer).
          return {
            kind: 'firewall_rule.delete',
            details: { ruleId: row.id, backend, inEffect: false },
            ...this.stagedRuleChange(backend, row, remaining, protectedPorts(state, nodeAgentListenPort()), 'remove'),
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

      const remaining = (await this.rulesRepository.findByItemId(itemId)).filter(
        (candidate) => candidate.backend === backend && candidate.id !== row.id,
      );
      const change = this.ruleChange(backend, row, remaining, protectedPorts(state, nodeAgentListenPort()), 'remove');

      return {
        kind: 'firewall_rule.delete',
        details: { ruleId: row.id, backend },
        ...change,
        audit: { action: 'delete', resourceType: 'firewall_rule', resourceId: row.id },
        onApplied,
      };
    });
  }

  // ---- addresses, routes, forwarding, NAT, links ----

  async addAddress(
    subscriptionId: string,
    itemId: string,
    dto: NetworkAddressCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeAddress(dto));

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      const iface = state.interfaces.find((candidate) => candidate.name === spec.interface);

      if (!iface || iface.loopback) {
        throw new BadRequestException('Unknown interface');
      }

      this.assertNotOwned(resolveNetworkInterfaceOwner(iface.name)?.module ?? null);

      if (
        iface.master &&
        state.interfaces.some((candidate) => candidate.name === iface.master && candidate.kind === 'bond')
      ) {
        throw new BadRequestException(`${iface.name} is a member of ${iface.master}: add the address to the bond`);
      }

      if (iface.addresses.some((address) => `${address.address}/${address.prefixLength}` === spec.address)) {
        throw new ConflictException('The interface has this address already');
      }

      const entries = await this.entriesForChange(itemId);
      const row = this.entriesRepository.build({ ...this.ownerIds(target), kind: 'address', spec: { ...spec } });

      return {
        kind: 'address.add',
        details: { interface: spec.interface, address: spec.address },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: [addressDeleteCommand(spec), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: 'add', resourceType: 'address', resourceId: spec.address },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeAddress(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'address', options, (entry) => ({
      kind: 'address.remove',
      details: { interface: entry.spec['interface'], address: entry.spec['address'] },
      apply: [addressDeleteCommand(entry.spec as never), NETWORK_APPLY_COMMAND].join('\n'),
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'address', resourceId: String(entry.spec['address']) },
    }));
  }

  async addRoute(
    subscriptionId: string,
    itemId: string,
    dto: NetworkRouteCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeRoute(dto));

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (spec.interface && !state.interfaces.some((candidate) => candidate.name === spec.interface)) {
        throw new BadRequestException('Unknown interface');
      }

      // Interfaces and routes of other modules (e.g. Interconnect) are managed there.
      this.assertNotOwned(resolveRouteOwner(spec, state)?.module ?? null);

      const exists = state.routes.some(
        (route) => routeDestination(route) === spec.destination && (route.metric ?? null) === spec.metric,
      );

      if (exists) {
        throw new ConflictException('A route to this destination exists already');
      }

      const entries = await this.entriesForChange(itemId);
      const row = this.entriesRepository.build({ ...this.ownerIds(target), kind: 'route', spec: { ...spec } });

      return {
        kind: 'route.add',
        details: { destination: spec.destination },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: [routeDeleteCommand(spec), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: 'add', resourceType: 'route', resourceId: spec.destination },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeRoute(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'route', options, (entry) => ({
      kind: 'route.remove',
      details: { destination: entry.spec['destination'] },
      apply: [routeDeleteCommand(entry.spec as never), NETWORK_APPLY_COMMAND].join('\n'),
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'route', resourceId: String(entry.spec['destination']) },
    }));
  }

  async setForwarding(
    subscriptionId: string,
    itemId: string,
    dto: NetworkForwardingDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    if (dto.family !== 'ipv4' && dto.family !== 'ipv6') {
      throw new BadRequestException('family must be ipv4 or ipv6');
    }

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.entriesForChange(itemId);
      const current = state.forwarding[dto.family];
      const familyEntries = entries.filter(
        (entry) => entry.kind === 'forwarding' && entry.spec['family'] === dto.family,
      );
      const owned = familyEntries.find((entry) => entry.ownerModule);

      if (!dto.enabled && owned) {
        this.assertNotOwned(owned.ownerModule);
      }

      const existing = familyEntries.find((entry) => !entry.ownerModule);
      let next = entries.map(toEntryRow);
      let onApplied: () => Promise<void> = async () => undefined;

      if (dto.enabled && !existing) {
        const row = this.entriesRepository.build({
          ...this.ownerIds(target),
          kind: 'forwarding',
          spec: { family: dto.family },
        });

        next = [...next, toEntryRow(row)];

        onApplied = async () => {
          await this.entriesRepository.save(row);
        };
      } else if (!dto.enabled && existing) {
        next = next.filter((entry) => entry.id !== existing.id);

        onApplied = async () => {
          await this.entriesRepository.deleteById(existing.id);
        };
      }

      return {
        kind: 'forwarding.set',
        details: { family: dto.family, enabled: dto.enabled },
        files: [networkStateFile(collectStateEntries(next))],
        apply: [forwardingCommand(dto.family, dto.enabled), NETWORK_APPLY_COMMAND].join('\n'),
        rollback: [forwardingCommand(dto.family, current), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: dto.enabled ? 'enable' : 'disable', resourceType: 'forwarding', resourceId: dto.family },
        onApplied,
      };
    });
  }

  async addMasquerade(
    subscriptionId: string,
    itemId: string,
    dto: NetworkMasqueradeCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeMasquerade(dto));

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (!state.interfaces.some((candidate) => candidate.name === spec.interface && !candidate.loopback)) {
        throw new BadRequestException('Unknown interface');
      }

      const entries = await this.entriesForChange(itemId);

      if (
        entries.some(
          (entry) =>
            entry.kind === 'masquerade' &&
            entry.spec['interface'] === spec.interface &&
            entry.spec['source'] === spec.source,
        )
      ) {
        throw new ConflictException('This NAT rule exists already');
      }

      const row = this.entriesRepository.build({ ...this.ownerIds(target), kind: 'masquerade', spec: { ...spec } });

      return {
        kind: 'masquerade.add',
        details: { interface: spec.interface, source: spec.source },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: NETWORK_APPLY_COMMAND,
        audit: { action: 'add', resourceType: 'masquerade', resourceId: `${spec.source}>${spec.interface}` },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeMasquerade(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'masquerade', options, (entry) => ({
      kind: 'masquerade.remove',
      details: { interface: entry.spec['interface'], source: entry.spec['source'] },
      apply: NETWORK_APPLY_COMMAND,
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'masquerade', resourceId: entry.id },
    }));
  }

  async setLinkState(
    subscriptionId: string,
    itemId: string,
    interfaceName: string,
    dto: NetworkLinkStateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const name = unwrap(validateInterfaceName(interfaceName));

    if (dto.state !== 'up' && dto.state !== 'down') {
      throw new BadRequestException('state must be up or down');
    }

    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const iface = state.interfaces.find((candidate) => candidate.name === name);

      if (!iface || iface.loopback) {
        throw new BadRequestException('Unknown interface');
      }

      if (dto.state === 'down' && name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be brought down');
      }

      this.assertNotOwned(resolveNetworkInterfaceOwner(name)?.module ?? null);

      return {
        kind: 'link.set',
        details: { interface: name, state: dto.state },
        files: [],
        apply: linkStateCommand(name, dto.state),
        rollback: linkStateCommand(name, dto.state === 'up' ? 'down' : 'up'),
        audit: { action: dto.state, resourceType: 'interface', resourceId: name },
      };
    });
  }

  // ---- bonds and VLANs ----

  /** Creates a bond of free (non-primary, not enslaved, not module-owned) physical or dummy interfaces. */
  async createBond(
    subscriptionId: string,
    itemId: string,
    dto: NetworkBondCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeBond(dto));

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.entriesForChange(itemId);

      this.assertLinkNameFree(state, entries, spec.name);
      this.assertBondMembers(state, entries, spec, null);

      const row = this.entriesRepository.build({ ...this.ownerIds(target), kind: 'bond', spec: { ...spec } });

      return this.linkChange({
        kind: 'bond.create',
        details: { name: spec.name, mode: spec.mode, members: spec.members },
        next: [...entries.map(toEntryRow), toEntryRow(row)],
        audit: { action: 'create', resourceType: 'bond', resourceId: spec.name },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      });
    });
  }

  /** Updates a bond created by Decabill (mode, members, options; the name stays). */
  async updateBond(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    dto: NetworkBondUpdateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.findLinkEntry(itemId, entryId, 'bond');
      const current = entry.spec as unknown as NetworkBondSpec;
      const mode = dto.mode ?? current.mode;
      const keep = mode === current.mode;
      const spec = unwrap(
        normalizeBond({
          name: current.name,
          mode,
          members: dto.members ?? current.members,
          miimon: dto.miimon ?? current.miimon,
          primary: dto.primary !== undefined ? dto.primary : keep ? current.primary : null,
          lacpRate: dto.lacpRate !== undefined ? dto.lacpRate : keep ? current.lacpRate : null,
          xmitHashPolicy: dto.xmitHashPolicy !== undefined ? dto.xmitHashPolicy : keep ? current.xmitHashPolicy : null,
          mtu: dto.mtu !== undefined ? dto.mtu : current.mtu,
        }),
      );
      const entries = await this.entriesRepository.findByItemId(itemId);

      this.assertBondMembers(state, entries, spec, current);

      return this.linkChange({
        kind: 'bond.update',
        details: { name: spec.name, mode: spec.mode, members: spec.members },
        next: entries.map((candidate) =>
          candidate.id === entry.id ? { ...toEntryRow(candidate), spec: { ...spec } } : toEntryRow(candidate),
        ),
        audit: { action: 'update', resourceType: 'bond', resourceId: spec.name },
        onApplied: async () => {
          entry.spec = { ...spec };
          await this.entriesRepository.save(entry);
        },
      });
    });
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  async deleteBond(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.findLinkEntry(itemId, entryId, 'bond');
      const name = String(entry.spec['name']);
      const entries = await this.entriesRepository.findByItemId(itemId);

      if (name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be removed');
      }

      this.assertNoDependents(state, entries, name);

      return this.linkChange({
        kind: 'bond.delete',
        details: { name },
        next: entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow),
        audit: { action: 'delete', resourceType: 'bond', resourceId: name },
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      });
    });
  }

  /**
   * Creates a VLAN on an Ethernet-type interface: a physical interface (the primary one included: the parent stays as
   * it is), a bond (Decabill or system) or a Layer-2 tunnel of another module (gretap / VXLAN, the owner keeps it).
   */
  async createVlan(
    subscriptionId: string,
    itemId: string,
    dto: NetworkVlanCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeVlan(dto));

    return await this.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.entriesForChange(itemId);

      this.assertVlanParent(state, entries, spec, null);
      this.assertLinkNameFree(state, entries, spec.name);

      const row = this.entriesRepository.build({ ...this.ownerIds(target), kind: 'vlan', spec: { ...spec } });

      return this.linkChange({
        kind: 'vlan.create',
        details: { name: spec.name, parent: spec.parent, vlanId: spec.vlanId },
        next: [...entries.map(toEntryRow), toEntryRow(row)],
        audit: { action: 'create', resourceType: 'vlan', resourceId: spec.name },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      });
    });
  }

  /** Updates a VLAN created by Decabill (id, name, MTU; the parent stays). */
  async updateVlan(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    dto: NetworkVlanUpdateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.findLinkEntry(itemId, entryId, 'vlan');
      const current = entry.spec as unknown as NetworkVlanSpec;
      const vlanId = dto.vlanId ?? current.vlanId;
      // A name that followed the default (`<parent>.<id>`) follows a new id too.
      const defaultName = current.name === `${current.parent}.${current.vlanId}`;
      const spec = unwrap(
        normalizeVlan({
          parent: current.parent,
          vlanId,
          name: dto.name ?? (defaultName ? undefined : current.name),
          mtu: dto.mtu !== undefined ? dto.mtu : current.mtu,
        }),
      );
      const entries = await this.entriesRepository.findByItemId(itemId);

      if (spec.name !== current.name) {
        this.assertNoDependents(state, entries, current.name);
        this.assertLinkNameFree(state, entries, spec.name);
      }

      this.assertVlanParent(state, entries, spec, current);

      return this.linkChange({
        kind: 'vlan.update',
        details: { name: spec.name, parent: spec.parent, vlanId: spec.vlanId },
        next: entries.map((candidate) =>
          candidate.id === entry.id ? { ...toEntryRow(candidate), spec: { ...spec } } : toEntryRow(candidate),
        ),
        audit: { action: 'update', resourceType: 'vlan', resourceId: spec.name },
        onApplied: async () => {
          entry.spec = { ...spec };
          await this.entriesRepository.save(entry);
        },
      });
    });
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  async deleteVlan(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.findLinkEntry(itemId, entryId, 'vlan');
      const name = String(entry.spec['name']);
      const entries = await this.entriesRepository.findByItemId(itemId);

      if (name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be removed');
      }

      this.assertNoDependents(state, entries, name);

      return this.linkChange({
        kind: 'vlan.delete',
        details: { name },
        next: entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow),
        audit: { action: 'delete', resourceType: 'vlan', resourceId: name },
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      });
    });
  }

  // ---- lifecycle (module hooks) ----

  /** Add-on activation: installs the tooling in the background (failures as `addon.collection_failed`). */
  async startProvisionInstall(subscriptionId: string, itemId: string | undefined): Promise<void> {
    if (!itemId) {
      this.logger.warn(`Network Manager activation without a service item (subscription ${subscriptionId})`);

      return;
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      return;
    }

    this.host.startTooling(item, 'install', (error) => this.publishCollectionFailed(subscriptionId, itemId, error));
  }

  /**
   * Teardown. Subscription end: the server is deleted right after, only Decabill's rows are removed. Deactivation:
   * firewall, rules, addresses and routes stay as they are; the tooling is removed only when the catalog add-on says
   * so (`NETWORK_UNINSTALL_ON_DEACTIVATION`), best effort.
   */
  async teardown(params: {
    subscriptionId: string;
    itemId?: string;
    reason?: 'deactivation' | 'subscription-teardown';
    configDefaults?: Record<string, string> | null;
  }): Promise<void> {
    if (params.reason === 'subscription-teardown') {
      await this.rulesRepository.deleteBySubscriptionId(params.subscriptionId);
      await this.entriesRepository.deleteBySubscriptionId(params.subscriptionId);
      await this.changesRepository.deleteBySubscriptionId(params.subscriptionId);
      await this.summariesRepository.deleteBySubscriptionId(params.subscriptionId);
      await this.assignmentsRepository.deleteBySubscriptionId(params.subscriptionId);

      return;
    }

    if (!params.itemId || !resolveNetworkManagerConfig(params.configDefaults).uninstallOnDeactivation) {
      return;
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(params.itemId, params.subscriptionId);

    if (!item) return;

    try {
      await this.host.assertReachable(item);
      // Background (can take minutes): the deactivation must not wait for the package manager.
      this.host.startTooling(item, 'uninstall', (error) =>
        this.logger.warn(
          `Network Manager uninstall on deactivation failed for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Network Manager uninstall on deactivation skipped for item ${params.itemId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // ---- module API (owned rows, readiness, detection): see NetworkManagerModuleApi ----

  /**
   * Readiness of the Network Manager on one service: `ready` once the tooling is installed (cached summary, else a live
   * detection cached for {@link READINESS_CACHE_MS}), `pending` while it installs or cannot be checked yet, `failed`
   * after a failed install (until the next install starts). A service without tooling and without a running install
   * (e.g. the API restarted during the install) gets the install started again.
   */
  async readiness(subscriptionId: string, itemId: string): Promise<AddonReadiness> {
    if (this.host.toolingRunKind(itemId) === 'install') return 'pending';

    if (this.host.toolingFailure(itemId)) return 'failed';

    const summary = await this.summariesRepository.findByItemId(itemId);

    if (summary?.toolingInstalled) return 'ready';

    const cached = this.readinessCache.get(itemId);

    if (cached && cached.expiresAt > Date.now()) return cached.value;

    let target: NetworkTarget;

    try {
      target = await this.resolveTarget(subscriptionId, itemId, {}, true);
    } catch {
      return 'pending';
    }

    let state: NetworkHostState;

    try {
      state = await this.host.detect(target.item);
    } catch {
      this.cacheReadiness(itemId, 'pending');

      return 'pending';
    }

    if (state.toolingInstalled) {
      const rules = await this.rulesRepository.findByItemId(itemId);

      await this.persistSummary(
        target.item,
        state,
        buildFirewallRuleList(state, this.ruleRows(rules), resolveRulesBackend(state, rules)).length,
      );
      this.cacheReadiness(itemId, 'ready');

      return 'ready';
    }

    this.host.startTooling(target.item, 'install', (error) =>
      this.publishCollectionFailed(subscriptionId, itemId, error),
    );
    this.cacheReadiness(itemId, 'pending');

    return 'pending';
  }

  /**
   * Side-effect-free readiness for read paths (GET endpoints): running install, failure, cached summary and the cached
   * live result only; no host detection and never an install start. Unknown state is `pending`.
   */
  async peekReadiness(itemId: string): Promise<AddonReadiness> {
    if (this.host.toolingRunKind(itemId) === 'install') return 'pending';

    if (this.host.toolingFailure(itemId)) return 'failed';

    if ((await this.summariesRepository.findByItemId(itemId))?.toolingInstalled) return 'ready';

    const cached = this.readinessCache.get(itemId);

    return cached && cached.expiresAt > Date.now() ? cached.value : 'pending';
  }

  /** Starts the tooling install when it is missing and none runs (module retry); `started` false otherwise. */
  async ensureTooling(subscriptionId: string, itemId: string): Promise<{ started: boolean; installed: boolean }> {
    const target = await this.resolveTarget(subscriptionId, itemId, {}, true);

    if (this.host.isToolingBusy(itemId)) return { started: false, installed: false };

    let installed: boolean;

    try {
      installed = (await this.host.detect(target.item)).toolingInstalled;
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    if (installed) return { started: false, installed: true };

    this.readinessCache.delete(itemId);

    return {
      started: this.host.startTooling(target.item, 'install', (error) =>
        this.publishCollectionFailed(subscriptionId, itemId, error),
      ),
      installed: false,
    };
  }

  /** Read-only host state (interfaces, addresses, routes, firewall, private networks incl. the provider's private IP). */
  async detectForModule(subscriptionId: string, itemId: string): Promise<NetworkHostState> {
    const target = await this.resolveTarget(subscriptionId, itemId, {}, true);
    let state: NetworkHostState;

    try {
      state = await this.host.detect(target.item);
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    return withProviderPrivateIp(state, providerPrivateIp(target.item));
  }

  async listOwnedRows(
    subscriptionId: string,
    itemId: string,
    ownerModule: string,
  ): Promise<{ rules: NetworkOwnedRuleRow[]; entries: NetworkOwnedEntryRow[] }> {
    const [rules, entries] = await Promise.all([
      this.rulesRepository.findByItemIdAndOwner(itemId, ownerModule),
      this.entriesRepository.findByItemIdAndOwner(itemId, ownerModule),
    ]);

    return {
      rules: rules
        .filter((row) => row.subscriptionId === subscriptionId)
        .map((row) => ({ id: row.id, ref: row.ownerRef, backend: row.backend, spec: row.spec })),
      entries: entries
        .filter((row) => row.subscriptionId === subscriptionId)
        .map((row) => ({ id: row.id, ref: row.ownerRef, kind: row.kind, spec: row.spec })),
    };
  }

  /** DB only (subscription teardown: the server is deleted right after). */
  async deleteOwnedRows(subscriptionId: string, itemId: string, ownerModule: string): Promise<void> {
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) return;

    await this.rulesRepository.deleteByItemIdAndOwner(itemId, ownerModule);
    await this.entriesRepository.deleteByItemIdAndOwner(itemId, ownerModule);
  }

  /**
   * One change of an owning module through the regular pipeline (busy lock, host lock, commit-confirm with automatic
   * rollback, history, audit `network_manager.owned_change.<apply|remove>`, events). Skips ownership, customer access
   * and suspension checks; the service must be live with Network Manager active and its tooling installed. Owned rules
   * and entries are validated like customer input (module scope: forward chain, outgoing interfaces, wildcards); SSH
   * and the node agent still cannot be blocked. The owner's files are written with Network Manager's, its `apply` runs
   * after Network Manager's own commands, its `rollback` before them. A plan without any effect is a no-op
   * (changeId null). Busy, failed and unreachable outcomes throw ConflictException like customer changes.
   */
  async applyOwnedChange(
    subscriptionId: string,
    itemId: string,
    owner: NetworkOwner,
    plan: NetworkOwnedChangePlan,
    removeAll = false,
  ): Promise<{ changeId: string | null; status: NetworkManagerChangeStatus }> {
    const ownerModule = unwrap(validateOwnerModule(owner.module));
    const ownerRef = unwrap(validateOwnerRef(owner.ref));
    const kind = typeof plan.kind === 'string' && OWNED_KIND_PATTERN.test(plan.kind) ? plan.kind : null;

    if (!kind) throw new BadRequestException('Invalid change kind');

    if (ownerModule === NETWORK_MANAGER_MODULE_KEY) throw new BadRequestException('Invalid owner module');

    const addRules = (plan.addRules ?? []).map((input) => ({
      ref: input.ref === undefined ? ownerRef : unwrap(validateOwnerRef(input.ref)),
      spec: unwrap(normalizeFirewallRule(input, { scope: 'module' })),
    }));
    const addEntries = (plan.addEntries ?? []).map((input) => ({
      ref: input.ref === undefined ? ownerRef : unwrap(validateOwnerRef(input.ref)),
      kind: input.kind,
      spec: unwrap(normalizeOwnedEntry(input.kind, input.spec)),
    }));
    const removeRuleRefs = new Set((plan.removeRuleRefs ?? []).map((ref) => unwrap(validateOwnerRef(ref))));
    const removeEntryRefs = new Set((plan.removeEntryRefs ?? []).map((ref) => unwrap(validateOwnerRef(ref))));
    const ownerFiles = plan.files ?? [];

    for (const file of ownerFiles) {
      const error = validateOwnedChangeFile(file);

      if (error) throw new BadRequestException(error);
    }

    const options: NetworkAccessOptions = { actorUserId: plan.actorUserId, asAdmin: !!plan.asAdmin };

    return await this.runChange(
      subscriptionId,
      itemId,
      options,
      async (target, state) => {
        const rules = await this.rulesRepository.findByItemId(itemId);
        const entries = await this.entriesRepository.findByItemId(itemId);
        const isOwn = (row: { ownerModule: string | null }) => row.ownerModule === ownerModule;
        const removedRules = rules.filter(
          (row) => isOwn(row) && (removeAll || (row.ownerRef !== null && removeRuleRefs.has(row.ownerRef))),
        );
        const removedEntries = entries.filter(
          (row) => isOwn(row) && (removeAll || (row.ownerRef !== null && removeEntryRefs.has(row.ownerRef))),
        );
        const keptRules = rules.filter((row) => !removedRules.includes(row));
        const keptEntries = entries.filter((row) => !removedEntries.includes(row));
        const backend = resolveRulesBackend(state, rules);
        const rowBackend = backend ?? state.defaultBackend;
        const inEffect = !!backend && backend === state.activeBackend;
        const protectedList = protectedPorts(state, nodeAgentListenPort());
        const newRules: NetworkManagerRuleEntity[] = [];

        for (const { ref, spec } of addRules) {
          const unsupported = backend ? backendSupportsRule(backend, spec) : null;

          if (unsupported) throw new BadRequestException(unsupported);

          if (ruleBlocksProtectedPort(spec, protectedList, state.primaryInterface)) {
            throw new BadRequestException('This rule would block a protected port (SSH or the node agent)');
          }

          // Idempotent: the module's rule with this reference exists already.
          const present = [...keptRules, ...newRules].some(
            (row) => isOwn(row) && row.ownerRef === ref && row.backend === rowBackend && sameRule(row.spec, spec),
          );

          if (!present) {
            newRules.push(
              this.rulesRepository.build({
                ...this.ownerIds(target),
                backend: rowBackend,
                spec,
                id: randomUUID(),
                ownerModule,
                ownerRef: ref,
              }),
            );
          }
        }

        if (keptRules.length + newRules.length > MAX_NETWORK_RULES_PER_ITEM) {
          throw new BadRequestException(`At most ${MAX_NETWORK_RULES_PER_ITEM} firewall rules per service`);
        }

        const newEntries: NetworkManagerEntryEntity[] = [];

        for (const { ref, kind: entryKind, spec } of addEntries) {
          const present = [...keptEntries, ...newEntries].some(
            (row) =>
              isOwn(row) &&
              row.ownerRef === ref &&
              row.kind === entryKind &&
              JSON.stringify(row.spec) === JSON.stringify(spec),
          );

          if (!present) {
            newEntries.push(
              this.entriesRepository.build({
                ...this.ownerIds(target),
                kind: entryKind,
                spec,
                ownerModule,
                ownerRef: ref,
              }),
            );
          }
        }

        if (keptEntries.length + newEntries.length > MAX_NETWORK_ENTRIES_PER_ITEM) {
          throw new BadRequestException(`At most ${MAX_NETWORK_ENTRIES_PER_ITEM} network entries per service`);
        }

        const rulesChanged = newRules.length > 0 || removedRules.length > 0;
        const entriesChanged = newEntries.length > 0 || removedEntries.length > 0;
        const ownerWork = ownerFiles.length > 0 || !!plan.apply?.trim();

        if (!rulesChanged && !entriesChanged && !ownerWork) {
          return { ...EMPTY_PLAN, noop: true };
        }

        const files: NetworkChangeFile[] = [];
        const apply: string[] = [];
        const rollback: string[] = [];

        if (rulesChanged && backend) {
          const ruleCommands = this.ownedRuleCommands({
            backend,
            inEffect,
            kept: keptRules.filter((row) => row.backend === backend),
            added: newRules,
            removed: removedRules.filter((row) => row.backend === backend),
            protectedList,
          });

          files.push(...ruleCommands.files);
          apply.push(...ruleCommands.apply);
          rollback.push(...ruleCommands.rollback);
        }

        if (entriesChanged) {
          const keptRows = keptEntries.map(toEntryRow);
          const remainingSpecs = new Set(keptRows.map((row) => `${row.kind} ${JSON.stringify(row.spec)}`));

          files.push(networkStateFile(collectStateEntries([...keptRows, ...newEntries.map(toEntryRow)])));

          // Removed addresses and routes go now (apply only replaces); forwarding stays as it is on the host.
          for (const row of removedEntries) {
            if (remainingSpecs.has(`${row.kind} ${JSON.stringify(row.spec)}`)) continue;

            if (row.kind === 'address') apply.push(addressDeleteCommand(row.spec as never));

            if (row.kind === 'route') apply.push(routeDeleteCommand(row.spec as never));
          }

          for (const row of newEntries) {
            if (row.kind === 'address') rollback.push(addressDeleteCommand(row.spec as never));

            if (row.kind === 'route') rollback.push(routeDeleteCommand(row.spec as never));

            if (row.kind === 'forwarding') {
              const family = row.spec['family'] as 'ipv4' | 'ipv6';

              rollback.push(forwardingCommand(family, state.forwarding[family]));
            }
          }

          apply.push(NETWORK_APPLY_COMMAND);
          rollback.push(NETWORK_APPLY_COMMAND);
        }

        files.push(...ownerFiles);

        if (plan.apply?.trim()) apply.push(plan.apply.trim());

        const nmRollback = rollback.join('\n');
        const fullRollback = [plan.rollback?.trim() ?? '', nmRollback].filter(Boolean).join('\n');
        const localOnly = files.length === 0 && apply.length === 0;

        return {
          kind,
          details: {
            ...(plan.details ?? {}),
            owner: ownerModule,
            ownerRef,
            rulesAdded: newRules.length,
            rulesRemoved: removedRules.length,
            entriesAdded: newEntries.length,
            entriesRemoved: removedEntries.length,
          },
          files,
          apply: apply.join('\n'),
          rollback: fullRollback,
          ...(localOnly ? { localOnly: true } : {}),
          ...(plan.sensitive ? { sensitive: true } : {}),
          audit: {
            action: removeAll ? 'remove' : 'apply',
            resourceType: 'owned_change',
            resourceId: `${ownerModule}:${ownerRef}`,
          },
          onApplied: async () => {
            await this.rulesRepository.saveMany(newRules);
            await this.rulesRepository.deleteByIds(removedRules.map((row) => row.id));
            await this.entriesRepository.saveMany(newEntries);
            await this.entriesRepository.deleteByIds(removedEntries.map((row) => row.id));
          },
        };
      },
      () => this.resolveTarget(subscriptionId, itemId, options, true),
    );
  }

  /** Host commands of added and removed rule rows of a module or a preset (nftables file, native commands online or offline; inverse for rollback). */
  ownedRuleCommands(params: {
    backend: NetworkFirewallBackend;
    inEffect: boolean;
    kept: readonly NetworkManagerRuleEntity[];
    added: readonly NetworkManagerRuleEntity[];
    removed: readonly NetworkManagerRuleEntity[];
    protectedList: readonly number[];
  }): { files: NetworkChangeFile[]; apply: string[]; rollback: string[] } {
    const { backend, inEffect, kept, added, removed } = params;

    if (backend === 'nftables') {
      return {
        files: [firewallFile(this.nftFile([...kept, ...added], params.protectedList))],
        apply: [NFT_RELOAD_COMMAND],
        rollback: [NFT_RELOAD_COMMAND],
      };
    }

    const commandsOf = (spec: NetworkFirewallRuleSpec, id: string) => {
      if (backend === 'ufw') return { add: buildUfwAddCommand(spec, id), remove: buildUfwDeleteCommand(spec) };

      return inEffect
        ? { add: buildFirewalldAddCommand(spec), remove: buildFirewalldDeleteCommand(spec) }
        : { add: buildFirewalldOfflineAddCommand(spec), remove: buildFirewalldOfflineDeleteCommand(spec) };
    };
    const apply: string[] = [];
    const rollback: string[] = [];

    // A host rule shared with another row (same match) is added once and removed only with the last row.
    for (const row of removed) {
      if (kept.some((other) => sameRule(other.spec, row.spec))) continue;

      const commands = commandsOf(row.spec, row.id);

      apply.push(commands.remove);
      rollback.unshift(commands.add);
    }

    added.forEach((row, index) => {
      const shared = [...kept, ...added.slice(0, index)].some((other) => sameRule(other.spec, row.spec));

      if (shared) return;

      const commands = commandsOf(row.spec, row.id);

      apply.push(commands.add);
      rollback.unshift(commands.remove);
    });

    return { files: [], apply, rollback };
  }

  private cacheReadiness(itemId: string, value: AddonReadiness): void {
    this.readinessCache.set(itemId, { value, expiresAt: Date.now() + READINESS_CACHE_MS });

    if (this.readinessCache.size > 5000) {
      const now = Date.now();

      for (const [key, entry] of this.readinessCache) {
        if (entry.expiresAt <= now) this.readinessCache.delete(key);
      }
    }
  }

  // ---- collect ----

  /** Collect job: refreshes the summary and resolves unconfirmed changes (rolled back by the host). */
  async collectItem(item: SubscriptionItemEntity): Promise<NetworkHostState> {
    const state = await this.host.detect(item);

    await this.reconcilePendingChanges(item, state);

    const rules = await this.rulesRepository.findByItemId(item.id);

    await this.persistSummary(
      item,
      state,
      buildFirewallRuleList(state, this.ruleRows(rules), resolveRulesBackend(state, rules)).length,
    );

    return state;
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    await this.publishCollectionFailed(subscriptionId, itemId, error);
  }

  // ---- parts of this add-on (IDS / IPS, presets) ----

  /** Access-checked target for reading, or for changes (customer access setting); `internal`: background work. */
  async target(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    access: 'read' | 'write' | 'internal',
  ): Promise<NetworkTarget> {
    return access === 'write'
      ? await this.resolveWriteTarget(subscriptionId, itemId, options)
      : await this.resolveTarget(subscriptionId, itemId, options, access === 'internal');
  }

  /** One change through the regular pipeline; `internal` skips the checks of the requesting user. */
  async change(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
    access: 'write' | 'internal' = 'write',
  ): Promise<{ changeId: string | null; status: NetworkManagerChangeStatus }> {
    return await this.runChange(subscriptionId, itemId, options, build, () =>
      this.target(subscriptionId, itemId, options, access),
    );
  }

  /**
   * Runs `work` while no change can run on the server, and refuses it while one does (also on another API replica: its
   * change is recorded before the server is touched) or the server still rolls one back.
   */
  async whileIdle<T>(itemId: string, work: () => Promise<T>): Promise<T> {
    if (!this.host.tryBeginChange(itemId)) throw changeRunning();

    try {
      const recent = await this.changesRepository.findRecentByItemId(itemId, 5);
      const openFor: Partial<Record<NetworkManagerChangeStatus, number>> = {
        pending: RUNNING_CHANGE_MS,
        rollback_pending: PENDING_ROLLBACK_MS,
      };

      if (recent.some(({ status, createdAt }) => Date.now() - createdAt.getTime() < (openFor[status] ?? 0))) {
        throw changeRunning();
      }

      return await work();
    } finally {
      this.host.endChange(itemId);
    }
  }

  /** Audit entry and `addon.action_performed` of an action without a network change. */
  async audit(
    target: NetworkTarget,
    options: NetworkAccessOptions,
    action: { action: string; resourceType: string; resourceId: string; status?: string },
  ): Promise<void> {
    await this.recordAction(target, options, action);
  }

  // ---- internals ----

  private async withChange(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
  ): Promise<NetworkChangeResultDto> {
    const result = await this.runChange(subscriptionId, itemId, options, build, () =>
      this.resolveWriteTarget(subscriptionId, itemId, options),
    );

    return { changeId: result.changeId ?? '', status: result.status };
  }

  /**
   * The change pipeline: target, per-item busy lock, detection, tooling check, pending reconciliation, plan, change row,
   * host change (commit-confirm, direct or local only), status transition, `onApplied`, events and audit. A `noop` plan
   * ends before the change row (changeId null).
   */
  private async runChange(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
    resolve: () => Promise<NetworkTarget>,
  ): Promise<{ changeId: string | null; status: NetworkManagerChangeStatus }> {
    const target = await resolve();

    if (!this.host.tryBeginChange(itemId)) {
      throw changeRunning();
    }

    try {
      let state: NetworkHostState;

      try {
        state = await this.host.detect(target.item);
      } catch {
        throw new ConflictException('The server could not be reached');
      }

      if (!state.toolingInstalled) {
        throw new ConflictException({
          message: 'The network tooling is not installed',
          code: NETWORK_TOOLING_MISSING_CODE,
        });
      }

      if (state.pendingChangeIds.length > 0) {
        const stillPending = await this.reconcilePendingChanges(target.item, state);

        if (stillPending.length > 0) {
          throw changeRunning('A previous change is still waiting for its rollback; try again shortly');
        }
      }

      const plan = await build(target, state);

      if (plan.noop) {
        return { changeId: null, status: 'applied' };
      }

      const config = resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues);
      const change = await this.changesRepository.create({
        subscriptionId,
        itemId,
        kind: plan.kind,
        details: plan.details,
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      });
      let outcome: NetworkHostChangeOutcome;
      let error: string | undefined;

      if (plan.localOnly) {
        outcome = 'applied';
      } else if (plan.direct) {
        ({ outcome, error } = await this.host.applyDirect(target.item, {
          files: plan.files,
          apply: plan.apply,
          ...(plan.sensitive ? { sensitive: true } : {}),
        }));
      } else {
        ({ outcome, error } = await this.host.applyWithConfirmation(target.item, {
          changeId: change.id,
          rollbackSeconds: config.rollbackSeconds,
          files: plan.files,
          apply: plan.apply,
          rollback: plan.rollback,
          ...(plan.sensitive ? { sensitive: true } : {}),
        }));
      }

      // Conditional transitions: a concurrent reconciliation may already have recorded the outcome.
      if (outcome === 'applied') {
        if (
          await this.changesRepository.transitionStatus(change.id, ['pending'], 'applied', { confirmedAt: new Date() })
        ) {
          await plan.onApplied?.();
          this.publishOwner(target, 'network_change.applied', { changeId: change.id, kind: plan.kind });
        }
      } else {
        const status = outcome === 'busy' ? 'failed' : outcome;

        if (
          (await this.changesRepository.transitionStatus(change.id, ['pending'], status, { error: error ?? null })) &&
          status === 'rolled_back'
        ) {
          this.publishOwner(target, 'network_change.rolled_back', { changeId: change.id, kind: plan.kind });
        }
      }

      await this.recordAction(target, options, { ...plan.audit, changeId: change.id, status: outcome });

      if (outcome === 'busy') {
        throw changeRunning(error);
      }

      if (outcome === 'failed') {
        throw new ConflictException(error ?? 'The change could not be applied on the server');
      }

      return { changeId: change.id, status: outcome };
    } finally {
      this.host.endChange(itemId);
    }
  }

  private async removeEntry(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    kind: NetworkManagerEntryKind,
    options: NetworkAccessOptions,
    describe: (entry: NetworkManagerEntryEntity) => Omit<PlannedChange, 'files' | 'onApplied'>,
  ): Promise<NetworkChangeResultDto> {
    return await this.withChange(subscriptionId, itemId, options, async () => {
      const entry = await this.entriesRepository.findByIdAndItemId(entryId, itemId);

      if (!entry || entry.kind !== kind) {
        throw new NotFoundException('Entry not found');
      }

      this.assertNotOwned(entry.ownerModule);

      const entries = await this.entriesRepository.findByItemId(itemId);
      const next = entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow);

      return {
        ...describe(entry),
        files: [networkStateFile(collectStateEntries(next))],
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      };
    });
  }

  private async entriesForChange(itemId: string): Promise<NetworkManagerEntryEntity[]> {
    const entries = await this.entriesRepository.findByItemId(itemId);

    if (entries.length >= MAX_NETWORK_ENTRIES_PER_ITEM) {
      throw new BadRequestException(`At most ${MAX_NETWORK_ENTRIES_PER_ITEM} network entries per service`);
    }

    return entries;
  }

  private ruleChange(
    backend: NetworkFirewallBackend,
    row: NetworkManagerRuleEntity,
    others: readonly NetworkManagerRuleEntity[],
    protectedList: readonly number[],
    direction: 'add' | 'remove',
  ): Pick<PlannedChange, 'files' | 'apply' | 'rollback'> {
    if (backend === 'nftables') {
      const rows = direction === 'add' ? [...others, row] : [...others];

      return {
        files: [firewallFile(this.nftFile(rows, protectedList))],
        apply: NFT_RELOAD_COMMAND,
        rollback: NFT_RELOAD_COMMAND,
      };
    }

    // Another row (e.g. an owned one) still needs the same host rule: only Decabill's row changes.
    if (others.some((other) => sameRule(other.spec, row.spec))) {
      return { files: [], apply: '', rollback: '' };
    }

    const commands = buildNativeRuleCommands(backend, row.spec, row.id);

    return direction === 'add'
      ? { files: [], apply: commands.add, rollback: commands.remove }
      : { files: [], apply: commands.remove, rollback: commands.add };
  }

  /**
   * Rule change of a firewall that is off: ufw stores rules while inactive, firewalld gets them in its permanent
   * configuration (`firewall-offline-cmd`), the Decabill nftables file is rewritten without loading it.
   */
  private stagedRuleChange(
    backend: NetworkFirewallBackend,
    row: NetworkManagerRuleEntity,
    others: readonly NetworkManagerRuleEntity[],
    protectedList: readonly number[],
    direction: 'add' | 'remove',
  ): Pick<PlannedChange, 'files' | 'apply' | 'rollback' | 'direct'> {
    if (backend === 'nftables') {
      const rows = direction === 'add' ? [...others, row] : [...others];

      return { files: [firewallFile(this.nftFile(rows, protectedList))], apply: '', rollback: '', direct: true };
    }

    const apply =
      backend === 'ufw'
        ? direction === 'add'
          ? buildUfwAddCommand(row.spec, row.id)
          : buildUfwDeleteCommand(row.spec)
        : direction === 'add'
          ? buildFirewalldOfflineAddCommand(row.spec)
          : buildFirewalldOfflineDeleteCommand(row.spec);

    return { files: [], apply, rollback: '', direct: true };
  }

  private nftFile(rows: readonly NetworkManagerRuleEntity[], protectedList: readonly number[]): string {
    return buildNftFirewallFile({
      rules: rows.filter((row) => !row.isProtected).map((row) => ({ id: row.id, spec: row.spec })),
      protectedPorts: protectedList,
    });
  }

  /**
   * Bond / VLAN change: network.conf with the next entries; the apply program is brought up to date first (hosts
   * installed before bonds and VLANs). The rollback restores network.conf and re-applies it, which removes a new bond
   * or VLAN, re-creates a removed one and re-attaches released members.
   */
  private linkChange(params: {
    kind: string;
    details: Record<string, unknown>;
    next: ManagedEntryRow[];
    audit: PlannedChange['audit'];
    onApplied: () => Promise<void>;
  }): PlannedChange {
    return {
      kind: params.kind,
      details: params.details,
      files: [networkStateFile(collectStateEntries(params.next))],
      apply: [applyProgramUpgradeCommand(), NETWORK_APPLY_COMMAND].join('\n'),
      rollback: NETWORK_APPLY_COMMAND,
      audit: params.audit,
      onApplied: params.onApplied,
    };
  }

  /** Bond / VLAN entry created by the customer or an admin (system interfaces have none: they cannot be changed). */
  private async findLinkEntry(
    itemId: string,
    entryId: string,
    kind: 'bond' | 'vlan',
  ): Promise<NetworkManagerEntryEntity> {
    const entry = await this.entriesRepository.findByIdAndItemId(entryId, itemId);

    if (!entry || entry.kind !== kind) {
      throw new NotFoundException(kind === 'bond' ? 'Bond not found' : 'VLAN not found');
    }

    this.assertNotOwned(entry.ownerModule);

    return entry;
  }

  /** A new bond / VLAN name must not exist on the server, in the entries, or in a module's name space. */
  private assertLinkNameFree(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    name: string,
  ): void {
    const owner = resolveNetworkInterfaceOwner(name);

    if (owner) {
      throw new BadRequestException(
        `The name ${name} is reserved for interfaces of ${this.ownerOf(owner.module).label}: choose another name`,
      );
    }

    if (
      state.interfaces.some((iface) => iface.name === name) ||
      entries.some((entry) => (entry.kind === 'bond' || entry.kind === 'vlan') && entry.spec['name'] === name)
    ) {
      throw new ConflictException(`An interface named ${name} exists already`);
    }
  }

  /**
   * Members of a new or updated bond: existing physical or dummy interfaces, never the primary interface (SSH path) or
   * one carrying a default route, not owned by another module, not a member of another bond (system or Decabill), no
   * VLANs on them, and newly added members without Decabill addresses, routes or NAT rules (they would stop working).
   * System NICs other than the primary one may be enslaved.
   */
  private assertBondMembers(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    spec: NetworkBondSpec,
    current: NetworkBondSpec | null,
  ): void {
    for (const member of spec.members) {
      const iface = state.interfaces.find((candidate) => candidate.name === member);

      if (!iface) {
        throw new BadRequestException(`Unknown interface ${member}`);
      }

      const kind = interfaceKind(iface);

      if (!BOND_MEMBER_INTERFACE_KINDS.includes(kind)) {
        throw new BadRequestException(`Only physical or dummy interfaces can join a bond (${member} is ${kind})`);
      }

      if (
        member === state.primaryInterface ||
        state.routes.some((route) => route.destination === 'default' && route.device === member)
      ) {
        throw new BadRequestException(`${member} carries the default route (SSH) and cannot join a bond`);
      }

      this.assertNotOwned(resolveNetworkInterfaceOwner(member)?.module ?? null);

      if (iface.master && iface.master !== spec.name) {
        throw new BadRequestException(`${member} is already a member of ${iface.master}`);
      }

      const otherBond = entries.find(
        (entry) =>
          entry.kind === 'bond' &&
          entry.spec['name'] !== spec.name &&
          Array.isArray(entry.spec['members']) &&
          (entry.spec['members'] as unknown[]).includes(member),
      );

      if (otherBond) {
        throw new BadRequestException(`${member} is already a member of ${String(otherBond.spec['name'])}`);
      }

      const vlans = [
        ...state.interfaces
          .filter((candidate) => candidate.kind === 'vlan' && candidate.parent === member)
          .map((v) => v.name),
        ...entries
          .filter((entry) => entry.kind === 'vlan' && entry.spec['parent'] === member)
          .map((e) => String(e.spec['name'])),
      ];

      if (vlans.length > 0) {
        throw new BadRequestException(
          `${member} carries VLANs (${[...new Set(vlans)].join(', ')}) and cannot join a bond`,
        );
      }

      if (!current?.members.includes(member)) {
        const used = this.dependentsOf(entries, member);

        if (used.length > 0) {
          throw new BadRequestException(
            `${member} has addresses, routes or NAT rules managed by Decabill (${used.join(', ')}): remove them first`,
          );
        }
      }
    }
  }

  /** Parent of a VLAN: an existing Ethernet-type interface that is no bond member; one VLAN per parent and id. */
  private assertVlanParent(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    spec: NetworkVlanSpec,
    current: NetworkVlanSpec | null,
  ): void {
    const parent = state.interfaces.find((candidate) => candidate.name === spec.parent);
    const decabillBond = entries.some((entry) => entry.kind === 'bond' && entry.spec['name'] === spec.parent);

    // An update may keep a VLAN whose parent is gone for now (e.g. a tunnel coming up again).
    if (!parent && !(current && current.parent === spec.parent) && !decabillBond) {
      throw new BadRequestException(`Unknown interface ${spec.parent}`);
    }

    if (parent) {
      const kind = interfaceKind(parent);

      if (kind === 'vlan') {
        throw new BadRequestException('VLANs on VLANs are not supported');
      }

      if (!ETHERNET_INTERFACE_KINDS.includes(kind)) {
        throw new BadRequestException(`VLAN tagging needs an Ethernet-type interface (${spec.parent} is ${kind})`);
      }

      if (
        parent.master &&
        state.interfaces.some((candidate) => candidate.name === parent.master && candidate.kind === 'bond')
      ) {
        throw new BadRequestException(`${spec.parent} is a member of ${parent.master}: tag the bond instead`);
      }
    }

    const taken =
      state.interfaces.some(
        (iface) =>
          iface.kind === 'vlan' &&
          iface.parent === spec.parent &&
          iface.vlanId === spec.vlanId &&
          iface.name !== current?.name,
      ) ||
      entries.some(
        (entry) =>
          entry.kind === 'vlan' &&
          entry.spec['parent'] === spec.parent &&
          entry.spec['vlanId'] === spec.vlanId &&
          entry.spec['name'] !== current?.name,
      );

    if (taken) {
      throw new ConflictException(`VLAN ${spec.vlanId} exists on ${spec.parent} already`);
    }
  }

  /** Addresses, routes, NAT rules (any owner) and VLANs on an interface: a bond / VLAN with them cannot go. */
  private assertNoDependents(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    name: string,
  ): void {
    const dependents = [
      ...this.dependentsOf(entries, name),
      ...entries
        .filter((entry) => entry.kind === 'vlan' && entry.spec['parent'] === name)
        .map((entry) => `VLAN ${String(entry.spec['name'])}`),
      ...state.interfaces
        .filter(
          (iface) =>
            iface.kind === 'vlan' &&
            iface.parent === name &&
            !entries.some((entry) => entry.kind === 'vlan' && entry.spec['name'] === iface.name),
        )
        .map((iface) => `VLAN ${iface.name}`),
    ];

    if (dependents.length > 0) {
      throw new BadRequestException(`${name} is still in use: remove ${dependents.join(', ')} first`);
    }
  }

  /** Decabill addresses, routes and NAT rules on an interface (labels for messages). */
  private dependentsOf(entries: readonly NetworkManagerEntryEntity[], name: string): string[] {
    return entries.flatMap((entry) => {
      if (entry.spec['interface'] !== name) return [];

      switch (entry.kind) {
        case 'address':
          return [`address ${String(entry.spec['address'])}`];
        case 'route':
          return [`route ${String(entry.spec['destination'])}`];
        case 'masquerade':
          return [`NAT ${String(entry.spec['source'])}`];
        default:
          return [];
      }
    });
  }

  /** Rows of other modules cannot be changed through the Network Manager API (400 "Managed by <label>"). */
  private assertNotOwned(ownerModule: string | null | undefined): void {
    if (ownerModule) {
      throw new BadRequestException(`Managed by ${this.ownerOf(ownerModule).label}`);
    }
  }

  /** Adds the preset of the rules that belong to one. */
  private async withPresets(
    list: NetworkFirewallRuleDto[],
    rows: readonly NetworkManagerRuleEntity[],
  ): Promise<NetworkFirewallRuleDto[]> {
    const assigned = new Map(rows.flatMap((row) => (row.presetAssignmentId ? [[row.id, row] as const] : [])));

    if (assigned.size === 0) return list;

    const itemId = rows[0].itemId;
    const presets = new Map<string, { presetId: string; name: string }>();

    for (const assignment of await this.assignmentsRepository.findByItemId(itemId, 'firewall')) {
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
    for (const assignment of await this.assignmentsRepository.findByItemId(itemId, 'firewall')) {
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

  private ownerOf(module: string): NetworkRowOwner {
    return { module, label: this.addonModuleRegistry.get(module)?.displayName ?? module };
  }

  private ruleRows(rows: readonly NetworkManagerRuleEntity[]): ManagedRuleRow[] {
    return rows.map((row) => ({ ...toRuleRow(row), owner: row.ownerModule ? this.ownerOf(row.ownerModule) : null }));
  }

  private entryRows(rows: readonly NetworkManagerEntryEntity[]): ManagedEntryRow[] {
    return rows.map((row) => ({ ...toEntryRow(row), owner: row.ownerModule ? this.ownerOf(row.ownerModule) : null }));
  }

  private buildRule(
    target: NetworkTarget,
    backend: NetworkFirewallBackend,
    spec: NetworkFirewallRuleSpec,
    isProtected: boolean,
  ): NetworkManagerRuleEntity {
    return this.rulesRepository.build({ ...this.ownerIds(target), backend, spec, isProtected, id: randomUUID() });
  }

  private ownerIds(target: NetworkTarget): { subscriptionId: string; itemId: string } {
    return { subscriptionId: target.item.subscriptionId, itemId: target.item.id };
  }

  /**
   * Brings the change history in line with the host markers (runs from the overview, before a change and in the collect
   * job, possibly concurrently: every transition is conditional and only the call that made it publishes):
   * - `.pending` changes whose rollback timer is gone (a reboot, a timer that never ran) are rolled back now,
   * - open changes (`rollback_pending`, or `pending` for longer than a change can take, e.g. the API restarted between
   *   apply and confirmation) take the outcome of their marker: rolled back, confirmed, or unknown (no marker),
   * - markers of recorded changes are removed.
   * Returns the ids still pending on the host (their rollback timer is running).
   */
  private async reconcilePendingChanges(item: SubscriptionItemEntity, state: NetworkHostState): Promise<string[]> {
    const recovered = state.pendingChangeIds.length > 0 ? await this.host.recoverStaleChanges(item) : [];
    const pending = state.pendingChangeIds.filter((id) => !recovered.includes(id));
    const rolledBack = new Set([...state.rolledBackChangeIds, ...recovered]);
    const confirmed = new Set(state.confirmedChangeIds);
    const open = await this.changesRepository.findOpenByItemId(item.id, new Date(Date.now() - OPEN_CHANGE_GRACE_MS));
    const openIds = new Set(open.map((change) => change.id));
    // Recovered or rolled back changes of recent `pending` rows (another replica's change failed) are recorded too.
    const extra = await this.changesRepository.findByIdsAndItemId(
      [...rolledBack].filter((id) => !openIds.has(id)),
      item.id,
    );

    for (const change of [
      ...open,
      ...extra.filter(
        (row) => rolledBack.has(row.id) && (row.status === 'pending' || row.status === 'rollback_pending'),
      ),
    ]) {
      if (rolledBack.has(change.id)) {
        if (await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'rolled_back')) {
          await this.publishRolledBack(item, change.subscriptionId, change.id, change.kind);
        }
      } else if (confirmed.has(change.id)) {
        await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'applied', {
          confirmedAt: new Date(),
        });
      } else if (!pending.includes(change.id) && openIds.has(change.id)) {
        await this.changesRepository.transitionStatus(change.id, ['pending', 'rollback_pending'], 'failed', {
          error: 'Outcome unknown',
        });
      }
    }

    // Markers of recorded changes go (recent `pending` rows keep theirs: their own request records the outcome).
    const markerIds = [...rolledBack, ...confirmed];
    const rows = await this.changesRepository.findByIdsAndItemId(markerIds, item.id);
    const cutoff = Date.now() - OPEN_CHANGE_GRACE_MS;
    const removable = markerIds.filter((id) => {
      const row = rows.find((candidate) => candidate.id === id);

      return !row || row.status !== 'pending' || row.createdAt.getTime() < cutoff;
    });

    await this.host.cleanupMarkers(item, removable);

    return pending;
  }

  private async publishRolledBack(
    item: SubscriptionItemEntity,
    subscriptionId: string,
    changeId: string,
    kind: string,
  ) {
    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

      this.billingNotificationPublisher.publish(
        'network_change.rolled_back',
        { subscriptionId, itemId: item.id, changeId, kind },
        subscription.userId,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `network_change.rolled_back not published: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async persistSummary(
    item: SubscriptionItemEntity,
    state: NetworkHostState,
    ruleCount: number,
  ): Promise<void> {
    try {
      await this.summariesRepository.upsertSummary({
        itemId: item.id,
        subscriptionId: item.subscriptionId,
        toolingInstalled: state.toolingInstalled,
        firewallBackend: state.activeBackend,
        ruleCount,
        interfaceCount: state.interfaces.filter((iface) => !iface.loopback).length,
        dockerDetected: state.dockerDetected,
        lastCollectedAt: new Date(),
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Network Manager summary not saved for item ${item.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private publishOwner(
    target: NetworkTarget,
    event: 'firewall_rule.created' | 'firewall_rule.deleted' | 'network_change.applied' | 'network_change.rolled_back',
    data: Record<string, unknown>,
  ): void {
    this.billingNotificationPublisher.publish(
      event,
      { subscriptionId: target.item.subscriptionId, itemId: target.item.id, ...data },
      target.ownerUserId,
    );
  }

  /** Audit entry `network_manager.<type>.<action>` plus the `addon.action_performed` webhook (ids only). */
  private async recordAction(
    target: NetworkTarget,
    options: NetworkAccessOptions,
    action: { action: string; resourceType: string; resourceId: string; changeId?: string; status?: string },
  ): Promise<void> {
    const event = {
      subscriptionId: target.item.subscriptionId,
      itemId: target.item.id,
      addonKey: NETWORK_MANAGER_MODULE_KEY,
      moduleKey: NETWORK_MANAGER_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
      ...(action.changeId ? { changeId: action.changeId, status: action.status } : {}),
    };

    await this.auditLog.log({
      process: `network_manager.${action.resourceType}.${action.action}`,
      level: action.status === 'failed' ? 'warn' : 'info',
      message: `Network: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: target.ownerUserId,
      correlationId: `network-manager:${target.item.id}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.billingNotificationPublisher.publish('addon.action_performed', event, target.ownerUserId);
  }

  private async resolveWriteTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkTarget> {
    const target = await this.resolveTarget(subscriptionId, itemId, options);

    if (
      !options.asAdmin &&
      resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues).customerAccess === 'read'
    ) {
      throw new ForbiddenException('Network changes are not available for this service');
    }

    return target;
  }

  /**
   * Access-checked target, reachable through its node agent or over SSH (CM access pattern). `internal` (module API):
   * no ownership and suspension checks; the service must still be live, the item active and Network Manager active.
   */
  private async resolveTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    internal = false,
  ): Promise<NetworkTarget> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!internal && !options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(NETWORK_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Network module is not registered');
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const moduleRow = activeAddons.find(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === NETWORK_MANAGER_MODULE_KEY,
    );

    if (!moduleRow) {
      throw new NotFoundException('The Network add-on is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin && !internal) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    await this.host.assertReachable(item);

    return { item, ownerUserId: subscription.userId, moduleRow };
  }

  private async publishCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Network Manager collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
      const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((candidate) => candidate.addon?.moduleKey === NETWORK_MANAGER_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.billingNotificationPublisher.publish(
        'addon.collection_failed',
        {
          subscriptionId,
          itemId,
          addonId: row.addon.id,
          addonKey: row.addon.key,
          addonName: row.addon.name,
          planId: plan.id,
          planName: plan.name,
          errorMessage: 'Unable to collect network information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      this.logger.warn(
        `Failed to publish network manager collection failure: ${publishError instanceof Error ? publishError.message : String(publishError)}`,
      );
    }
  }
}

/** What a change does on the host and in the database (see `runChange`). */
export interface PlannedChange {
  kind: string;
  details: Record<string, unknown>;
  files: NetworkChangeFile[];
  apply: string;
  rollback: string;
  /** No host change (e.g. removing a rule of a backend that is not running). */
  localOnly?: boolean;
  /** No effect on connectivity (rules of a firewall that is off): applied once under the host lock, no rollback. */
  direct?: boolean;
  /** The change script carries secrets (owner files): never kept by the node agent path. */
  sensitive?: boolean;
  audit: { action: string; resourceType: string; resourceId: string };
  /** Persists the Decabill rows; runs only after the change was confirmed. */
  onApplied?: () => Promise<void>;
  /** Nothing to change (module API: desired state reached): no change row, no host work. */
  noop?: boolean;
}

export function protectedPorts(state: Pick<NetworkHostState, 'sshPorts'>, agentPort: number): number[] {
  return [...new Set([...state.sshPorts, agentPort])].sort((a, b) => a - b);
}

function allowPortSpec(port: number, protocol: 'tcp' | 'udp', comment: string): NetworkFirewallRuleSpec {
  return { action: 'allow', protocol, portFrom: port, portTo: port, source: null, family: 'both', comment };
}

/** Plan without any work: ends before the change row. */
export const EMPTY_PLAN: PlannedChange = {
  kind: 'noop',
  details: {},
  files: [],
  apply: '',
  rollback: '',
  audit: { action: 'noop', resourceType: 'owned_change', resourceId: '-' },
};

export function validateOwnerModule(raw: unknown): ValidationResult<string> {
  return typeof raw === 'string' && OWNER_MODULE_PATTERN.test(raw) ? { value: raw } : { error: 'Invalid owner module' };
}

export function validateOwnerRef(raw: unknown): ValidationResult<string> {
  return typeof raw === 'string' && OWNER_REF_PATTERN.test(raw) ? { value: raw } : { error: 'Invalid owner reference' };
}

/** Normalized spec of an owned entry (same validation as the customer endpoints). */
export function normalizeOwnedEntry(
  kind: unknown,
  spec: Record<string, unknown> | null | undefined,
): ValidationResult<Record<string, unknown>> {
  const input = spec ?? {};

  switch (kind) {
    case 'address': {
      const result = normalizeAddress(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'route': {
      const result = normalizeRoute(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'masquerade': {
      const result = normalizeMasquerade(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'forwarding':
      return input['family'] === 'ipv4' || input['family'] === 'ipv6'
        ? { value: { family: input['family'] } }
        : { error: 'family must be ipv4 or ipv6' };
    default:
      return { error: 'Invalid entry kind' };
  }
}

/** Provider private IP of the item snapshot (literal address only), if other servers can share its network. */
function providerPrivateIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string | null {
  if (item.serverInfoSnapshot?.['isPrivateNetworkIsolated'] === true) return null;

  const value = item.serverInfoSnapshot?.['privateIp'];

  return typeof value === 'string' && isIP(value.trim()) !== 0 ? value.trim() : null;
}

/** Value of a validation, or a 400 with its message. */
export function unwrap<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) {
    throw new BadRequestException(result.error);
  }

  return result.value;
}

function toRuleRow(row: NetworkManagerRuleEntity) {
  return { id: row.id, backend: row.backend, spec: row.spec, isProtected: row.isProtected };
}

function toEntryRow(row: NetworkManagerEntryEntity): ManagedEntryRow {
  return { id: row.id, kind: row.kind, spec: row.spec };
}

function changeRunning(message = 'Another network change is in progress for this service'): ConflictException {
  return new ConflictException({ message, code: NETWORK_CHANGE_RUNNING_CODE });
}

/** Mode of the assigned IDS / IPS preset, null without one. */
function assignedIpsMode(
  assignments: readonly NetworkManagerPresetAssignmentEntity[],
): NetworkIpsConfig['mode'] | null {
  const assignment = assignments.find(({ appliedSpec }) => appliedSpec);
  const spec = assignment?.appliedSpec;

  return assignment && spec && !isFirewallPresetSpec(spec)
    ? effectiveIpsConfig(spec, assignment.overrides, []).mode
    : null;
}
