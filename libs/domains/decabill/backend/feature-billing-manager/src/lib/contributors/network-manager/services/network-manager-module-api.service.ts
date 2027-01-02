import type { AddonReadiness } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type { NetworkManagerChangeStatus } from '../entities/network-manager-change.entity';
import { type BindableAddress, bindableAddresses } from '../utils/network-manager-detect.utils';
import type { NetworkHostState } from '../utils/network-manager-overview.utils';

import {
  NetworkManagerService,
  type NetworkOwnedChangePlan,
  type NetworkOwnedEntryRow,
  type NetworkOwnedRuleRow,
  type NetworkOwner,
} from './network-manager.service';

/** Service of a subscription a module works on (the module resolved access already). */
export interface NetworkManagerTarget {
  subscriptionId: string;
  itemId: string;
}

export interface NetworkOwnedChangeResult {
  /** `applied`, `rollback_pending` or `rolled_back` (failed / busy throw); `applied` for a no-op. */
  status: NetworkManagerChangeStatus;
  /** Change history row; null when the plan had no effect (desired state reached). */
  changeId: string | null;
}

/**
 * Internal API of the Network Manager for other add-on modules (exported by NetworkManagerContributorModule; inject
 * it in a module that imports NetworkManagerContributorModule). Modules never touch the firewall or network.conf
 * themselves: they declare rows they own (`ownerModule` + `ownerRef`), and every host change goes through the
 * Network Manager pipeline, so it shares the per-service lock, the host lock (`/run/decabill-network-change.lock`),
 * commit-confirm with automatic rollback, the change history and the audit trail with customer changes.
 *
 * Owned rows are listed in the Network Manager tab with their owner and cannot be removed by customers or admins.
 * There are no ownership, customer-access or suspension checks here: the calling module authorizes its own users.
 * The service must be live, its item active, the Network Manager add-on active and (for changes) its tooling
 * installed (409 `NETWORK_TOOLING_MISSING` otherwise; wait for {@link readiness} first).
 */
@Injectable()
export class NetworkManagerModuleApi {
  constructor(private readonly networkManager: NetworkManagerService) {}

  /**
   * `ready` once the tooling is installed, `pending` while it installs (or the server cannot be checked yet; a lost
   * install is restarted), `failed` after a failed install. Cheap: cached summary first, live check cached 60 s.
   */
  async readiness(subscriptionId: string, itemId: string): Promise<AddonReadiness> {
    return await this.networkManager.readiness(subscriptionId, itemId);
  }

  /**
   * Like {@link readiness} but free of side effects (for GET endpoints): no live host detection, never an install
   * start; unknown state is `pending`.
   */
  async peekReadiness(_subscriptionId: string, itemId: string): Promise<AddonReadiness> {
    return await this.networkManager.peekReadiness(itemId);
  }

  /** Starts the tooling install when missing and none runs (retry after `failed`). */
  async ensureTooling(target: NetworkManagerTarget): Promise<{ started: boolean; installed: boolean }> {
    return await this.networkManager.ensureTooling(target.subscriptionId, target.itemId);
  }

  /**
   * Applies one owned change: adds rules / entries owned by `owner.module` (reference per row, default `owner.ref`),
   * removes the module's rows of the given references, and runs the owner's files / commands in the same
   * commit-confirm change (owner `apply` after Network Manager's commands, owner `rollback` before Network Manager's
   * rollback). Idempotent for rows that exist already; a plan without effect returns `changeId: null`.
   * Throws BadRequestException (invalid input, rule unsupported by the active firewall, a rule that would block SSH or
   * the node agent, limits), NotFoundException (no live service, Network Manager not active) and ConflictException
   * (busy, tooling missing, unreachable, apply failed).
   */
  async applyOwnedChange(
    target: NetworkManagerTarget,
    owner: NetworkOwner,
    plan: NetworkOwnedChangePlan,
  ): Promise<NetworkOwnedChangeResult> {
    return await this.networkManager.applyOwnedChange(target.subscriptionId, target.itemId, owner, plan);
  }

  /**
   * Removes the module's rows (all, or those of one reference) through the pipeline (deactivation). On subscription
   * teardown use {@link deleteOwnedRows} instead (no host work, the server is deleted right after).
   */
  async removeOwned(
    target: NetworkManagerTarget,
    ownerModule: string,
    ownerRef?: string,
    plan: Omit<NetworkOwnedChangePlan, 'addRules' | 'addEntries' | 'removeRuleRefs' | 'removeEntryRefs'> = {
      kind: `${ownerModule}.remove`,
    },
  ): Promise<NetworkOwnedChangeResult> {
    if (ownerRef !== undefined) {
      return await this.networkManager.applyOwnedChange(
        target.subscriptionId,
        target.itemId,
        { module: ownerModule, ref: ownerRef },
        { ...plan, removeRuleRefs: [ownerRef], removeEntryRefs: [ownerRef] },
      );
    }

    return await this.networkManager.applyOwnedChange(
      target.subscriptionId,
      target.itemId,
      { module: ownerModule, ref: 'all' },
      plan,
      true,
    );
  }

  /** DB-only removal of the module's rows of one service (subscription teardown). */
  async deleteOwnedRows(target: NetworkManagerTarget, ownerModule: string): Promise<void> {
    await this.networkManager.deleteOwnedRows(target.subscriptionId, target.itemId, ownerModule);
  }

  /** The module's rows on one service (no host access). */
  async listOwned(
    target: NetworkManagerTarget,
    ownerModule: string,
  ): Promise<{ rules: NetworkOwnedRuleRow[]; entries: NetworkOwnedEntryRow[] }> {
    return await this.networkManager.listOwnedRows(target.subscriptionId, target.itemId, ownerModule);
  }

  /**
   * Read-only host state: interfaces with addresses, routes, firewall backends, forwarding, tooling, plus
   * `privateNetworks` (private subnets of non-primary interfaces incl. the provider's private IP). Throws
   * ConflictException when the server cannot be reached.
   */
  async detect(target: NetworkManagerTarget): Promise<NetworkHostState> {
    return await this.networkManager.detectForModule(target.subscriptionId, target.itemId);
  }

  /**
   * Addresses of the server that services can bind to (global unicast addresses of its own interfaces; container
   * bridges excluded), from the live host state. Throws ConflictException when the server cannot be reached.
   */
  async bindableAddresses(target: NetworkManagerTarget): Promise<BindableAddress[]> {
    const state = await this.detect(target);

    return bindableAddresses(state.interfaces, state.primaryInterface);
  }
}
