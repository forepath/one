import type { NetworkHostState } from '@decabill/network-manager-api';
import { type AddonReadiness, SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../repositories/network-manager-preset-assignments.repository';
import { NetworkManagerRulesRepository } from '../repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from '../repositories/network-manager-summaries.repository';
import type { NetworkAccessOptions, NetworkTarget } from '../types/network-manager.types';
import { resolveNetworkManagerConfig } from '../utils/network-manager-config.utils';
import { buildFirewallRuleList, resolveRulesBackend } from '../utils/network-rule-list.utils';

import { NetworkManagerAccessService } from './network-manager-access.service';
import { NetworkManagerFailuresService } from './network-manager-failures.service';
import { NetworkManagerHostService } from './network-manager-host.service';
import { NetworkManagerOverviewService } from './network-manager-overview.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';

/** Live readiness result cache (a dependent polls the readiness while the tooling installs). */
const READINESS_CACHE_MS = 60_000;

/** The tooling on the server: installation, removal and whether others can build on it. */
@Injectable()
export class NetworkManagerSetupService {
  private readonly logger = new Logger(NetworkManagerSetupService.name);
  /** Live readiness checks of services whose cached summary is not ready yet (short-lived, per process). */
  private readonly readinessCache = new Map<string, { value: AddonReadiness; expiresAt: number }>();

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly access: NetworkManagerAccessService,
    private readonly host: NetworkManagerHostService,
    private readonly overview: NetworkManagerOverviewService,
    private readonly failures: NetworkManagerFailuresService,
    private readonly owners: NetworkManagerOwnersService,
    private readonly rulesRepository: NetworkManagerRulesRepository,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
    private readonly changesRepository: NetworkManagerChangesRepository,
    private readonly summariesRepository: NetworkManagerSummariesRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  async installTooling(
    subscriptionId: string,
    itemId: string,
    options: NetworkAccessOptions,
  ): Promise<{ started: boolean }> {
    const target = await this.access.resolveWriteTarget(subscriptionId, itemId, options);
    const started = this.host.startTooling(target.item, 'install', (error) =>
      this.failures.notifyCollectionFailed(subscriptionId, itemId, error),
    );

    if (started) {
      await this.access.recordAction(target, options, {
        action: 'install',
        resourceType: 'tooling',
        resourceId: itemId,
      });
    }

    return { started };
  }

  /** Add-on activation: installs the tooling in the background (failures as `addon.collection_failed`). */
  async startProvisionInstall(subscriptionId: string, itemId: string | undefined): Promise<void> {
    if (!itemId) {
      this.logger.warn(`Network Manager activation without a service item (subscription ${subscriptionId})`);

      return;
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      return;
    }

    this.host.startTooling(item, 'install', (error) =>
      this.failures.notifyCollectionFailed(subscriptionId, itemId, error),
    );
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

    const item = await this.services.findByIdAndSubscriptionId(params.itemId, params.subscriptionId);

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

  /**
   * Readiness of the Network Manager on one service: `ready` once the tooling is installed (cached summary, else a live
   * detection cached for {@link READINESS_CACHE_MS}), `pending` while it installs or cannot be checked yet, `failed`
   * after a failed install (until the next install starts). A service without tooling and without a running install
   * (e.g. the API restarted during the install) gets the install started again.
   */
  async getReadiness(subscriptionId: string, itemId: string): Promise<AddonReadiness> {
    if (this.host.toolingRunKind(itemId) === 'install') return 'pending';

    if (this.host.toolingFailure(itemId)) return 'failed';

    const summary = await this.summariesRepository.findByItemId(itemId);

    if (summary?.toolingInstalled) return 'ready';

    const cached = this.readinessCache.get(itemId);

    if (cached && cached.expiresAt > Date.now()) return cached.value;

    let target: NetworkTarget;

    try {
      target = await this.access.resolveTarget(subscriptionId, itemId, {}, true);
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
      const rules = await this.rulesRepository.listByItemId(itemId);

      await this.overview.saveSummary(
        target.item,
        state,
        buildFirewallRuleList(state, this.owners.toRuleRows(rules), resolveRulesBackend(state, rules)).length,
      );
      this.cacheReadiness(itemId, 'ready');

      return 'ready';
    }

    this.host.startTooling(target.item, 'install', (error) =>
      this.failures.notifyCollectionFailed(subscriptionId, itemId, error),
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
    const target = await this.access.resolveTarget(subscriptionId, itemId, {}, true);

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
        this.failures.notifyCollectionFailed(subscriptionId, itemId, error),
      ),
      installed: false,
    };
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
}
