import {
  ADDON_CATALOG,
  type AddonCatalogApi,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION } from '../constants/update-manager.constants';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';
import type { UpdateManagerRunRequest } from '../types/update-manager-run.types';
import type { UpdateManagerSetupRequest, UpdateManagerSetupWait } from '../types/update-manager-setup.types';
import { parseConfigBoolean, readDefaultAutomaticMode, toAutomaticMode } from '../utils/update-manager-config.utils';

import { UpdateManagerFailuresService } from './update-manager-failures.service';
import { UpdateManagerHostService } from './update-manager-host.service';
import { UpdateManagerRunSpecsService } from './update-manager-run-specs.service';
import { UpdateManagerRunsService } from './update-manager-runs.service';

/** Activation right after provisioning: sshd of a fresh server may take a while. */
const ACTIVATION_SSH_WAIT_MS = 10 * 60_000;
/** Deactivation removal: how often and how long to wait for a task that still runs. */
const UNINSTALL_WAIT_POLL_MS = 15_000;
const UNINSTALL_WAIT_MAX_MS = 45 * 60_000;

/** Installs and removes the tooling when the add-on starts and ends, always in the background. */
@Injectable()
export class UpdateManagerSetupService {
  private readonly logger = new Logger(UpdateManagerSetupService.name);
  /** Items with a tooling start in progress (one per server and process). */
  private readonly starting = new Set<string>();

  constructor(
    private readonly runs: UpdateManagerRunsService,
    private readonly specs: UpdateManagerRunSpecsService,
    private readonly host: UpdateManagerHostService,
    private readonly failures: UpdateManagerFailuresService,
    private readonly runsRepository: UpdateManagerRunsRepository,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
  ) {}

  /**
   * Activation: starts the install in the background (activation must not hold up provisioning). The detached script
   * waits for cloud-init and the host package lock itself. Failures are reported as collection failures. Returns false
   * when a start is already in progress.
   */
  startInstall(request: UpdateManagerSetupRequest): boolean {
    const { subscriptionId, itemId } = request;

    if (!itemId || this.starting.has(itemId)) {
      return false;
    }

    this.starting.add(itemId);
    void this.catalogDefaults(request.addonId)
      .then((defaults) =>
        this.startSystemRun(subscriptionId, itemId, {
          action: 'install-tooling',
          mode: toAutomaticMode(request.automaticUpdates) ?? readDefaultAutomaticMode(defaults),
        }),
      )
      .catch(async (error: unknown) => {
        this.logger.warn(
          `Update Manager tooling setup failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await this.failures.notifyCollectionFailed(subscriptionId, itemId, error);
      })
      .finally(() => this.starting.delete(itemId));

    return true;
  }

  /**
   * Admin-only flag `UPDATES_UNINSTALL_ON_DEACTIVATION` from the live catalog add-on (never the order-time snapshot);
   * `true`, `1` or `yes` in any case.
   */
  async isUninstallOnDeactivation(addonId: string | undefined): Promise<boolean> {
    const defaults = await this.catalogDefaults(addonId);

    return parseConfigBoolean(defaults?.[UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION]);
  }

  /**
   * Deactivation with "uninstall on deactivation": removes the tooling in the background (best effort). The only way the
   * tooling leaves a server: there is no API to remove it while the add-on is active.
   */
  startUninstall(
    { subscriptionId, itemId }: Pick<UpdateManagerSetupRequest, 'subscriptionId' | 'itemId'>,
    wait: UpdateManagerSetupWait = {},
  ): void {
    if (!itemId) return;

    void this.uninstallWhenIdle(subscriptionId, itemId, wait).catch((error: unknown) =>
      this.logger.warn(
        `Update Manager tooling removal failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
  }

  /**
   * A task may still run when the add-on is removed (e.g. the tooling install of a quick add-then-remove): wait for it
   * (checking it on the host, so it finishes without waiting for the sync job), then start the removal. Gives up with a
   * warning after the longest wait.
   */
  private async uninstallWhenIdle(
    subscriptionId: string,
    itemId: string,
    { pollMs = UNINSTALL_WAIT_POLL_MS, maxWaitMs = UNINSTALL_WAIT_MAX_MS }: UpdateManagerSetupWait,
  ): Promise<void> {
    const deadline = Date.now() + maxWaitMs;

    for (;;) {
      const running = await this.runsRepository.findRunningForItem(itemId);

      if (!running) {
        await this.startSystemRun(subscriptionId, itemId, { action: 'uninstall-tooling' });

        return;
      }

      if (running.action === 'uninstall-tooling') {
        return;
      }

      if (Date.now() >= deadline) {
        this.logger.warn(
          `Update Manager tooling removal for item ${itemId} gave up: task ${running.id} (${running.action}) is still running`,
        );

        return;
      }

      await this.finishIfEnded(subscriptionId, itemId, running);

      if (await this.runsRepository.findRunningForItem(itemId)) {
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
    }
  }

  /** Checks a running task on its host and finishes it when it ended (best effort). */
  private async finishIfEnded(subscriptionId: string, itemId: string, run: UpdateManagerRunEntity): Promise<void> {
    try {
      const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

      if (item && (await this.host.canExecute(item))) {
        await this.runs.syncRunsForItem(item, [run]);
      }
    } catch (error) {
      this.logger.debug(
        `Update Manager run check before tooling removal failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Tasks started by Decabill itself: no access check of a user. */
  private async startSystemRun(
    subscriptionId: string,
    itemId: string,
    request: UpdateManagerRunRequest,
  ): Promise<void> {
    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new Error('The service is not available yet');
    }

    if (!(await this.host.isReachable(item))) {
      throw new Error('The service has no reachable address or SSH access yet');
    }

    const running = await this.runsRepository.findRunningForItem(item.id);

    if (running?.action === request.action) {
      return;
    }

    const spec = await this.specs.buildSpec(subscriptionId, request);

    await this.runs.startRun(item, spec, { actorUserId: null, asAdmin: false, waitForSshMs: ACTIVATION_SSH_WAIT_MS });
  }

  /** Config defaults of the live catalog add-on (admin settings; never the order-time snapshot). */
  private async catalogDefaults(addonId: string | undefined): Promise<Record<string, unknown> | undefined> {
    if (!addonId) return undefined;

    try {
      return (await this.catalog.findById(addonId))?.configDefaultValues ?? undefined;
    } catch (error) {
      this.logger.warn(
        `Update Manager catalog config of add-on ${addonId} unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );

      return undefined;
    }
  }
}
