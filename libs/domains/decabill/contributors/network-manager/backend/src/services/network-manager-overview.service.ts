import type { NetworkHostState } from '@decabill/network-manager-api';
import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Injectable, Logger } from '@nestjs/common';

import type { NetworkManagerOverviewDto } from '../dto/network-overview.dto';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import { NetworkManagerIpsRepository } from '../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from '../repositories/network-manager-summaries.repository';
import type { NetworkAccessOptions } from '../types/network-manager.types';
import { protectedPorts } from '../utils/firewall/protected-ports.utils';
import { assignedIpsMode } from '../utils/ips/ips-config.utils';
import { buildForwardingOwners, buildMasqueradeList } from '../utils/network-entry-list.utils';
import { buildBondList, buildInterfaceList, buildVlanList } from '../utils/network-link-list.utils';
import { resolveNetworkManagerConfig } from '../utils/network-manager-config.utils';
import { buildRouteList } from '../utils/network-route-list.utils';
import { buildFirewallRuleList, resolveRulesBackend } from '../utils/network-rule-list.utils';

import { NetworkManagerAccessService } from './network-manager-access.service';
import { NetworkManagerFailuresService } from './network-manager-failures.service';
import { NetworkManagerHostService } from './network-manager-host.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';
import { NetworkManagerReconcileService } from './network-manager-reconcile.service';
import { NetworkManagerPresetRulesService } from './presets/network-manager-preset-rules.service';

/** State of the network of a server, live and as a stored summary. */
@Injectable()
export class NetworkManagerOverviewService {
  private readonly logger = new Logger(NetworkManagerOverviewService.name);

  constructor(
    private readonly access: NetworkManagerAccessService,
    private readonly owners: NetworkManagerOwnersService,
    private readonly host: NetworkManagerHostService,
    private readonly reconcile: NetworkManagerReconcileService,
    private readonly failures: NetworkManagerFailuresService,
    private readonly presetRules: NetworkManagerPresetRulesService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
    private readonly changesRepository: NetworkManagerChangesRepository,
    private readonly summariesRepository: NetworkManagerSummariesRepository,
    private readonly ipsRepository: NetworkManagerIpsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkManagerOverviewDto> {
    const target = await this.access.resolveTarget(subscriptionId, itemId, options);
    let state: NetworkHostState;

    try {
      state = await this.host.detect(target.item);
    } catch (error: unknown) {
      await this.failures.notifyCollectionFailed(subscriptionId, itemId, error);
      throw new ConflictException('Network information is not available right now');
    }

    await this.reconcile.reconcilePendingChanges(target.item, state);

    const config = resolveNetworkManagerConfig(target.moduleRow.addon?.configDefaultValues);
    const [rules, entries, changes, ips, ipsAssignments] = await Promise.all([
      this.rulesRepository.listByItemId(itemId),
      this.entriesRepository.listByItemId(itemId),
      this.changesRepository.listRecentByItemId(itemId),
      this.ipsRepository.findByItemId(itemId),
      this.assignmentsRepository.listByItemId(itemId, 'ips'),
    ]);
    const agentPort = this.host.getAgentPort();
    const rulesBackend = resolveRulesBackend(state, rules);
    const firewallRules = await this.presetRules.addPresets(
      buildFirewallRuleList(state, this.owners.toRuleRows(rules), rulesBackend),
      rules,
    );
    const entryRows = this.owners.toEntryRows(entries);

    await this.saveSummary(target.item, state, firewallRules.length);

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
      interfaces: buildInterfaceList(state, entryRows, this.owners.findInterfaceOwner),
      bonds: buildBondList(state, entryRows),
      vlans: buildVlanList(state, entryRows),
      routes: buildRouteList(state, entryRows, this.owners.findInterfaceOwner),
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

  /** Collect job: refreshes the summary and resolves unconfirmed changes (rolled back by the host). */
  async collectItem(item: ServiceRecord): Promise<NetworkHostState> {
    const state = await this.host.detect(item);

    await this.reconcile.reconcilePendingChanges(item, state);

    const rules = await this.rulesRepository.listByItemId(item.id);

    await this.saveSummary(
      item,
      state,
      buildFirewallRuleList(state, this.owners.toRuleRows(rules), resolveRulesBackend(state, rules)).length,
    );

    return state;
  }

  async saveSummary(item: ServiceRecord, state: NetworkHostState, ruleCount: number): Promise<void> {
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
}
