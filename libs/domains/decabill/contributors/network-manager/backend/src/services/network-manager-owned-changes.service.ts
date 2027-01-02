import { randomUUID } from 'node:crypto';

import {
  type NetworkChangeFile,
  type NetworkHostState,
  type NetworkManagerChangeStatus,
  type NetworkOwnedChangePlan,
  type NetworkOwnedEntryRow,
  type NetworkOwnedRuleRow,
  type NetworkOwner,
  normalizeFirewallRule,
  sameRule,
} from '@decabill/network-manager-api';
import { SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';

import { NETWORK_APPLY_COMMAND } from '../constants/network-apply-program.constants';
import { EMPTY_PLAN } from '../constants/network-changes.constants';
import {
  MAX_NETWORK_ENTRIES_PER_ITEM,
  MAX_NETWORK_RULES_PER_ITEM,
  NETWORK_MANAGER_MODULE_KEY,
} from '../constants/network-manager.constants';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import type { NetworkAccessOptions } from '../types/network-manager.types';
import { providerPrivateIp, withProviderPrivateIp } from '../utils/detect/host-state.utils';
import { backendSupportsRule } from '../utils/firewall/firewall-backends.utils';
import { ownedRuleCommands } from '../utils/firewall/firewall-changes.utils';
import { protectedPorts, ruleBlocksProtectedPort } from '../utils/firewall/protected-ports.utils';
import { validateOwnedChangeFile } from '../utils/network-change-scripts.utils';
import { addressDeleteCommand, forwardingCommand, routeDeleteCommand } from '../utils/network-commands.utils';
import { collectStateEntries, toEntryRow } from '../utils/network-entry-list.utils';
import { normalizeOwnedEntry, validateOwnerModule, validateOwnerRef } from '../utils/network-entry-validation.utils';
import { unwrap } from '../utils/network-errors.utils';
import { resolveRulesBackend } from '../utils/network-rule-list.utils';
import { serviceIds } from '../utils/network-service.utils';
import { networkStateFile } from '../utils/network-state-file.utils';

import { NetworkManagerAccessService } from './network-manager-access.service';
import { NetworkManagerChangesService } from './network-manager-changes.service';
import { NetworkManagerHostService } from './network-manager-host.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';

/** Owned change kinds (`interconnect.member.join`): history and audit only. */
const OWNED_KIND_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;

/** Rules and entries that belong to other add-ons, see the interface in the api part. */
@Injectable()
export class NetworkManagerOwnedChangesService {
  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly access: NetworkManagerAccessService,
    private readonly changes: NetworkManagerChangesService,
    private readonly host: NetworkManagerHostService,
    private readonly owners: NetworkManagerOwnersService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
  ) {}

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

    return await this.changes.runChange(
      subscriptionId,
      itemId,
      options,
      async (target, state) => {
        const rules = await this.rulesRepository.listByItemId(itemId);
        const entries = await this.entriesRepository.listByItemId(itemId);
        const isOwn = (row: { ownerModule: string | null }): boolean => row.ownerModule === ownerModule;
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
        const protectedList = protectedPorts(state, this.host.getAgentPort());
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
                ...serviceIds(target),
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
                ...serviceIds(target),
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
          const ruleCommands = ownedRuleCommands({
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
      () => this.access.resolveTarget(subscriptionId, itemId, options, true),
    );
  }

  /** Read-only host state (interfaces, addresses, routes, firewall, private networks incl. the provider's private IP). */
  async detectForModule(subscriptionId: string, itemId: string): Promise<NetworkHostState> {
    const target = await this.access.resolveTarget(subscriptionId, itemId, {}, true);
    let state: NetworkHostState;

    try {
      state = await this.host.detect(target.item);
    } catch {
      throw new ConflictException('The server could not be reached');
    }

    return withProviderPrivateIp(state, providerPrivateIp(target.item), this.owners.findInterfaceOwner);
  }

  async listOwnedRows(
    subscriptionId: string,
    itemId: string,
    ownerModule: string,
  ): Promise<{ rules: NetworkOwnedRuleRow[]; entries: NetworkOwnedEntryRow[] }> {
    const [rules, entries] = await Promise.all([
      this.rulesRepository.listByItemIdAndOwner(itemId, ownerModule),
      this.entriesRepository.listByItemIdAndOwner(itemId, ownerModule),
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
    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) return;

    await this.rulesRepository.deleteByItemIdAndOwner(itemId, ownerModule);
    await this.entriesRepository.deleteByItemIdAndOwner(itemId, ownerModule);
  }
}
