import { type ServiceRecord, SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { NETWORK_IPS_READY_MARKER, NETWORK_IPS_REMOVED_MARKER } from '../../constants/network-ips-scripts.constants';
import { SETUP_LIMITS } from '../../constants/network-ips-setup.constants';
import { NETWORK_NOTICE_IPS_FAILED, NETWORK_NOTICE_IPS_INACTIVE } from '../../constants/network-ips.constants';
import { NETWORK_MANAGER_SETUP_PURPOSE } from '../../constants/network-manager.constants';
import { NetworkManagerIpsRepository } from '../../repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from '../../repositories/network-manager-preset-assignments.repository';
import type { IpsSetupLimits, NetworkIpsConfig } from '../../types/network-ips.types';
import type { NetworkAccessOptions, NetworkTarget } from '../../types/network-manager.types';
import { defaultIpsConfig } from '../../utils/ips/ips-config.utils';
import { buildIpsInstallScript, buildIpsUninstallScript } from '../../utils/ips/ips-scripts.utils';
import { errorMessage, isBusy } from '../../utils/network-errors.utils';
import { resolveNetworkManagerConfig } from '../../utils/network-manager-config.utils';
import { isMarkerPresent } from '../../utils/network-tooling-scripts.utils';
import { NetworkManagerChangesService } from '../network-manager-changes.service';
import { NetworkManagerHostService } from '../network-manager-host.service';

import { NetworkManagerIpsCollectService } from './network-manager-ips-collect.service';
import { NetworkManagerIpsConfigService } from './network-manager-ips-config.service';
import { NetworkManagerIpsNoticesService } from './network-manager-ips-notices.service';

const REMOVE_TIMEOUT_MS = 40 * 60_000;
const HEARTBEAT_MS = 60_000;

/** Installation and removal of IDS / IPS in the background. Each run has an id, so a lost one can be taken over. */
@Injectable()
export class NetworkManagerIpsSetupService {
  private readonly logger = new Logger(NetworkManagerIpsSetupService.name);

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly changes: NetworkManagerChangesService,
    private readonly host: NetworkManagerHostService,
    private readonly ipsConfig: NetworkManagerIpsConfigService,
    private readonly ipsCollect: NetworkManagerIpsCollectService,
    private readonly ipsNotices: NetworkManagerIpsNoticesService,
    private readonly ipsRepository: NetworkManagerIpsRepository,
    private readonly assignmentsRepository: NetworkManagerPresetAssignmentsRepository,
  ) {}

  /**
   * Background part of enabling: never throws, the outcome is also the status of the row; `lost` when another process took the
   * run over (this one had no connection to the database for minutes).
   */
  async setup(
    target: NetworkTarget,
    options: NetworkAccessOptions,
    runId: string,
    { preset, limits = SETUP_LIMITS }: { preset?: NetworkIpsConfig; limits?: IpsSetupLimits } = {},
  ): Promise<{ outcome: 'active' | 'failed' | 'lost'; error?: unknown }> {
    const { item } = target;
    const stopHeartbeat = this.startHeartbeat(item.id, runId);

    try {
      const installed = await this.host.run(item, buildIpsInstallScript(), {
        timeoutMs: limits.installMs,
        purpose: NETWORK_MANAGER_SETUP_PURPOSE,
        mode: 'durable',
        waitForSshMs: limits.reachableMs,
      });

      if (installed.code !== 0 || !isMarkerPresent(installed.stdout, NETWORK_IPS_READY_MARKER)) {
        throw new Error('Fail2Ban could not be installed on the server');
      }

      if (!(await this.ipsRepository.beat(item.id, runId))) return this.lostRun(item.id);

      const config = preset ?? (await this.ipsRepository.findByItemId(item.id))?.config ?? defaultIpsConfig();
      const { status } = await this.ipsConfig.apply(item.subscriptionId, item.id, options, config, {
        access: 'internal',
        waitWhileBusy: true,
        runId,
      });

      if (status !== 'applied') throw new Error('The change was not confirmed and is rolled back');

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'active'))) return this.lostRun(item.id);

      await this.ipsRepository.saveCounters(item.id, null);
      this.ipsCollect.resumeRepairs(item.id);
      this.ipsNotices.notifierFor(item).resolve?.({ code: NETWORK_NOTICE_IPS_FAILED });
    } catch (error: unknown) {
      this.logger.warn(`IDS / IPS setup of item ${item.id} failed: ${errorMessage(error)}`);

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'failed', errorMessage(error)))) {
        return this.lostRun(item.id);
      }

      // The rollout of the preset tries it again.
      if (preset && isBusy(error)) return { outcome: 'failed', error };

      this.ipsNotices.notifierFor(item)({
        code: NETWORK_NOTICE_IPS_FAILED,
        severity: 'warning',
        defaultMessage: {
          en: 'IDS / IPS could not be set up on the server.',
          de: 'IDS / IPS konnte auf dem Server nicht eingerichtet werden.',
        },
      });

      return { outcome: 'failed', error };
    } finally {
      stopHeartbeat();
    }

    return { outcome: 'active' };
  }

  async removeFromHost(item: ServiceRecord, runId: string): Promise<void> {
    const stopHeartbeat = this.startHeartbeat(item.id, runId);

    try {
      const result = await this.host.run(item, buildIpsUninstallScript(), {
        timeoutMs: REMOVE_TIMEOUT_MS,
        purpose: NETWORK_MANAGER_SETUP_PURPOSE,
        mode: 'durable',
      });

      if (result.code !== 0 || !isMarkerPresent(result.stdout, NETWORK_IPS_REMOVED_MARKER)) {
        throw new Error('IDS / IPS could not be removed from the server');
      }

      if (!(await this.ipsRepository.finishRun(item.id, runId, 'off'))) {
        this.lostRun(item.id);

        return;
      }

      await this.ipsRepository.clearRemoval(item.id);

      this.ipsNotices.notifierFor(item).resolve?.({ code: NETWORK_NOTICE_IPS_FAILED });
      this.ipsNotices.notifierFor(item).resolve?.({ code: NETWORK_NOTICE_IPS_INACTIVE });
    } catch (error: unknown) {
      this.logger.warn(`IDS / IPS removal of item ${item.id} failed: ${errorMessage(error)}`);

      if (await this.ipsRepository.finishRun(item.id, runId, 'failed', errorMessage(error))) {
        await this.ipsRepository.clearRemoval(item.id);
      }
    } finally {
      stopHeartbeat();
    }
  }

  /**
   * Subscription end: the rows go (the server is deleted). Deactivation: presets are detached; IDS / IPS stays on the
   * server like the firewall does, unless the add-on removes its tooling.
   */
  async teardown(params: {
    subscriptionId: string;
    itemId?: string;
    reason?: 'deactivation' | 'subscription-teardown';
    configDefaults?: Record<string, string> | null;
  }): Promise<void> {
    if (params.reason === 'subscription-teardown') {
      await this.ipsRepository.deleteBySubscriptionId(params.subscriptionId);

      return;
    }

    if (!params.itemId) return;

    for (const assignment of await this.assignmentsRepository.listByItemId(params.itemId)) {
      if (assignment.kind === 'ips') await this.ipsConfig.keepPresetSettings(params.itemId, assignment);

      await this.assignmentsRepository.delete(assignment.id);
    }

    if (!resolveNetworkManagerConfig(params.configDefaults).uninstallOnDeactivation) return;

    if (await this.ipsRepository.requestRemoval(params.itemId)) {
      await this.startRequestedRemoval(params.itemId, params.subscriptionId);
    }
  }

  /** The add-on was activated again: a removal that has not started yet is dropped. */
  async cancelRemoval(itemId: string): Promise<void> {
    await this.ipsRepository.clearRemoval(itemId);
  }

  /** Job: removals of ended add-ons that had to wait for a change or an installation, or lost their process. */
  async resumeRemovals(): Promise<void> {
    for (const row of await this.ipsRepository.listRemovalRequested()) {
      await this.startRequestedRemoval(row.itemId, row.subscriptionId);
    }
  }

  inBackground(work: Promise<unknown>): void {
    void work.catch((error: unknown) => this.logger.warn(`IDS / IPS background work failed: ${errorMessage(error)}`));
  }

  /** Never throws: what cannot start now is tried again by the job. */
  private async startRequestedRemoval(itemId: string, subscriptionId: string): Promise<void> {
    try {
      const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);
      const runId = item
        ? await this.changes.whileIdle(itemId, () => this.ipsConfig.beginRun(itemId, ['active', 'failed'], 'removing'))
        : null;

      if (item && runId) this.inBackground(this.removeFromHost(item, runId));
    } catch (error: unknown) {
      this.logger.log(`IDS / IPS removal of item ${itemId} waits: ${errorMessage(error)}`);
    }
  }

  private lostRun(itemId: string): { outcome: 'lost' } {
    this.logger.warn(`IDS / IPS run of item ${itemId} was taken over by another process`);

    return { outcome: 'lost' };
  }

  private startHeartbeat(itemId: string, runId: string): () => void {
    const timer = setInterval(() => {
      this.ipsRepository
        .beat(itemId, runId)
        .catch((error: unknown) =>
          this.logger.warn(`IDS / IPS heartbeat of item ${itemId} failed: ${errorMessage(error)}`),
        );
    }, HEARTBEAT_MS);

    timer.unref();

    return () => clearInterval(timer);
  }
}
