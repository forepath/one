import { randomUUID } from 'node:crypto';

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
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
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
  NETWORK_TOOLING_MISSING_CODE,
  type NetworkFirewallBackend,
} from '../constants/network-manager.constants';
import type {
  NetworkAddressCreateDto,
  NetworkChangeResultDto,
  NetworkFirewallEnableDto,
  NetworkFirewallRuleCreateDto,
  NetworkForwardingDto,
  NetworkLinkStateDto,
  NetworkManagerOverviewDto,
  NetworkMasqueradeCreateDto,
  NetworkRouteCreateDto,
} from '../dto/network-manager.dto';
import type { NetworkManagerEntryEntity, NetworkManagerEntryKind } from '../entities/network-manager-entry.entity';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from '../repositories/network-manager-summaries.repository';
import {
  backendSupportsRule,
  buildNativeRuleCommands,
  buildFirewalldOfflineAddCommand,
  buildFirewalldOfflineDeleteCommand,
  buildNftFirewallFile,
  buildUfwAddCommand,
  buildUfwDeleteCommand,
} from '../utils/network-manager-firewall.utils';
import {
  buildFirewallRuleList,
  resolveRulesBackend,
  buildInterfaceList,
  buildMasqueradeList,
  buildRouteList,
  collectStateEntries,
  type ManagedEntryRow,
  type NetworkHostState,
} from '../utils/network-manager-overview.utils';
import {
  NETWORK_APPLY_COMMAND,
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
  normalizeFirewallRule,
  normalizeMasquerade,
  normalizeRoute,
  ruleBlocksProtectedPort,
  validateInterfaceName,
  type NetworkFirewallRuleSpec,
  type ValidationResult,
} from '../utils/network-manager-validation.utils';

import { NetworkManagerHostService, type NetworkHostChangeOutcome } from './network-manager-host.service';

/**
 * A `pending` change older than this has lost its request (API restart between apply and confirmation): longer than
 * apply (3 min) + confirmation (90 s) + the longest rollback window (600 s).
 */
const OPEN_CHANGE_GRACE_MS = 15 * 60_000;

export interface NetworkAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

interface NetworkTarget {
  item: SubscriptionItemEntity;
  ownerUserId: string;
  moduleRow: SubscriptionAddonEntity;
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

/**
 * Network Manager of a service: firewall (ufw, firewalld or the Decabill nftables table), interfaces and addresses,
 * routes, forwarding and NAT. Every write is a commit-confirm change: it is rolled back on the host by itself unless
 * Decabill can reach the server again afterwards. SSH and the node agent port can never be blocked.
 */
@Injectable()
export class NetworkManagerService {
  private readonly logger = new Logger(NetworkManagerService.name);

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
    const [rules, entries, changes] = await Promise.all([
      this.rulesRepository.findByItemId(itemId),
      this.entriesRepository.findByItemId(itemId),
      this.changesRepository.findRecentByItemId(itemId),
    ]);
    const agentPort = nodeAgentListenPort();
    const rulesBackend = resolveRulesBackend(state, rules);
    const firewallRules = buildFirewallRuleList(state, rules.map(toRuleRow), rulesBackend);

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
      networkStack: state.networkStack,
      primaryInterface: state.primaryInterface,
      interfaces: buildInterfaceList(state, entries.map(toEntryRow)),
      routes: buildRouteList(state, entries.map(toEntryRow)),
      policyRules: state.policyRules,
      forwarding: state.forwarding,
      masquerades: buildMasqueradeList(entries.map(toEntryRow)),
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
      const backend = resolveRulesBackend(state, await this.rulesRepository.findByItemId(itemId));

      if (!backend) {
        throw new ConflictException('No firewall is installed on the server');
      }

      // A firewall that is off stores the rule (no effect on connectivity yet): no rollback timer needed.
      const inEffect = backend === state.activeBackend;
      const unsupported = backendSupportsRule(backend, spec);

      if (unsupported) throw new BadRequestException(unsupported);

      const protectedList = protectedPorts(state, nodeAgentListenPort());

      if (ruleBlocksProtectedPort(spec, protectedList)) {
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

      const backend = row.backend as NetworkFirewallBackend;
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

      const exists = state.routes.some((route) => {
        const destination = route.destination.includes('/')
          ? route.destination
          : `${route.destination}/${route.family === 'ipv4' ? 32 : 128}`;

        return destination === spec.destination && (route.metric ?? null) === spec.metric;
      });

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
      const existing = entries.find((entry) => entry.kind === 'forwarding' && entry.spec['family'] === dto.family);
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

  // ---- collect ----

  /** Collect job: refreshes the summary and resolves unconfirmed changes (rolled back by the host). */
  async collectItem(item: SubscriptionItemEntity): Promise<void> {
    const state = await this.host.detect(item);

    await this.reconcilePendingChanges(item, state);

    const rules = await this.rulesRepository.findByItemId(item.id);

    await this.persistSummary(
      item,
      state,
      buildFirewallRuleList(state, rules.map(toRuleRow), resolveRulesBackend(state, rules)).length,
    );
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    await this.publishCollectionFailed(subscriptionId, itemId, error);
  }

  // ---- internals ----

  private async withChange(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
    build: (target: NetworkTarget, state: NetworkHostState) => Promise<PlannedChange>,
  ): Promise<NetworkChangeResultDto> {
    const target = await this.resolveWriteTarget(subscriptionId, itemId, options);

    if (!this.host.tryBeginChange(itemId)) {
      throw new ConflictException('Another network change is in progress for this service');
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
          message: 'The Network Manager tooling is not installed',
          code: NETWORK_TOOLING_MISSING_CODE,
        });
      }

      if (state.pendingChangeIds.length > 0) {
        const stillPending = await this.reconcilePendingChanges(target.item, state);

        if (stillPending.length > 0) {
          throw new ConflictException('A previous change is still waiting for its rollback; try again shortly');
        }
      }

      const plan = await build(target, state);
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
        ({ outcome, error } = await this.host.applyDirect(target.item, { files: plan.files, apply: plan.apply }));
      } else {
        ({ outcome, error } = await this.host.applyWithConfirmation(target.item, {
          changeId: change.id,
          rollbackSeconds: config.rollbackSeconds,
          files: plan.files,
          apply: plan.apply,
          rollback: plan.rollback,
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
        throw new ConflictException(error ?? 'Another network change is in progress for this service');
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
      message: `Network Manager: ${action.action} ${action.resourceType} ${action.resourceId}`,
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

  /** Access-checked target, reachable through its node agent or over SSH (CM access pattern). */
  private async resolveTarget(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkTarget> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(NETWORK_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Network Manager module is not registered');
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const moduleRow = activeAddons.find(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === NETWORK_MANAGER_MODULE_KEY,
    );

    if (!moduleRow) {
      throw new NotFoundException('Network Manager is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (item.suspendedAt && !options.asAdmin) {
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

interface PlannedChange {
  kind: string;
  details: Record<string, unknown>;
  files: NetworkChangeFile[];
  apply: string;
  rollback: string;
  /** No host change (e.g. removing a rule of a backend that is not running). */
  localOnly?: boolean;
  /** No effect on connectivity (rules of a firewall that is off): applied once under the host lock, no rollback. */
  direct?: boolean;
  audit: { action: string; resourceType: string; resourceId: string };
  /** Persists the Decabill rows; runs only after the change was confirmed. */
  onApplied?: () => Promise<void>;
}

export function protectedPorts(state: Pick<NetworkHostState, 'sshPorts'>, agentPort: number): number[] {
  return [...new Set([...state.sshPorts, agentPort])].sort((a, b) => a - b);
}

function allowPortSpec(port: number, protocol: 'tcp' | 'udp', comment: string): NetworkFirewallRuleSpec {
  return { action: 'allow', protocol, portFrom: port, portTo: port, source: null, family: 'both', comment };
}

/** Same match (comments ignored). */
export function sameRule(a: NetworkFirewallRuleSpec, b: NetworkFirewallRuleSpec): boolean {
  return (
    a.action === b.action &&
    a.protocol === b.protocol &&
    a.portFrom === b.portFrom &&
    a.portTo === b.portTo &&
    a.source === b.source &&
    a.family === b.family
  );
}

function unwrap<T>(result: ValidationResult<T>): T {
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
