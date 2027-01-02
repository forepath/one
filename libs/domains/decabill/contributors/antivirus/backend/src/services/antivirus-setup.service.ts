import { type ServiceRecord, SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { ANTIVIRUS_READY_MARKER, ANTIVIRUS_UNINSTALLED_MARKER } from '../constants/antivirus-setup-scripts.constants';
import { ANTIVIRUS_UNINSTALL_WAIT_MAX_MS } from '../constants/antivirus-setup.constants';
import { ANTIVIRUS_UNINSTALL_WAIT_POLL_MS } from '../constants/antivirus-setup.constants';
import { ANTIVIRUS_SETUP_PURPOSE, type AntivirusScannerModeSetting } from '../constants/antivirus.constants';
import { ANTIVIRUS_SETTINGS } from '../constants/antivirus.settings';
import { type AntivirusUninstallSchedule } from '../types/antivirus-setup.types';
import { type AntivirusSetupTask } from '../types/antivirus-setup.types';
import {
  buildAntivirusDisableScheduleScript,
  buildAntivirusInstallScript,
  buildAntivirusUninstallScript,
} from '../utils/antivirus-setup-scripts.utils';
import { resolveAntivirusMirrorUrl } from '../utils/antivirus-setup.utils';

import { AntivirusHostService } from './antivirus-host.service';

/** Cloud-init of a fresh server plus the first signature download can take a while. */
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const SETUP_TIMEOUT_MS = 25 * 60_000;
const DISABLE_TIMEOUT_MS = 60_000;

/**
 * Install and removal of ClamAV on a service's host. Both run in the background (activation must not hold up
 * provisioning; the console polls); one task per server and process at a time.
 */
@Injectable()
export class AntivirusSetupService {
  private readonly logger = new Logger(AntivirusSetupService.name);
  private readonly running = new Map<string, AntivirusSetupTask>();
  /** Items whose removal waits for a running setup task. */
  private readonly waiting = new Set<string>();

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly host: AntivirusHostService,
    @Inject(ANTIVIRUS_SETTINGS.token) private readonly settings: SettingsOf<typeof ANTIVIRUS_SETTINGS>,
  ) {}

  runningTask(itemId: string): AntivirusSetupTask | null {
    return this.running.get(itemId) ?? null;
  }

  /** Starts the install in the background; false when a task already runs for the item. */
  startInstall(
    ctx: { subscriptionId: string; subscriptionItemId?: string },
    scannerMode: AntivirusScannerModeSetting,
    onFailure?: (error: unknown) => Promise<void> | void,
  ): boolean {
    return this.startTask(ctx, 'install', () => this.install(ctx, scannerMode), onFailure);
  }

  /** Starts the removal in the background; false when a task already runs for the item. */
  startUninstall(
    ctx: { subscriptionId: string; subscriptionItemId?: string },
    onFailure?: (error: unknown) => Promise<void> | void,
  ): boolean {
    return this.startTask(ctx, 'uninstall', () => this.uninstall(ctx), onFailure);
  }

  /**
   * Removal on deactivation: starts at once when no setup task runs for the item; otherwise waits in the background
   * (poll every 15 s, at most 45 min) for the running task (e.g. the install of a quick re-activation) to finish, then
   * starts. `onGiveUp` is called when the task still runs after the wait. One waiter per item.
   */
  startUninstallWhenIdle(
    ctx: { subscriptionId: string; subscriptionItemId?: string },
    onFailure?: (error: unknown) => Promise<void> | void,
    onGiveUp?: (message: string) => void,
    options: { pollMs?: number; maxWaitMs?: number } = {},
  ): AntivirusUninstallSchedule {
    const itemId = ctx.subscriptionItemId;

    if (!itemId) return 'none';

    if (this.waiting.has(itemId)) return 'already-waiting';

    if (!this.running.has(itemId) && this.startUninstall(ctx, onFailure)) return 'started';

    const pollMs = options.pollMs ?? ANTIVIRUS_UNINSTALL_WAIT_POLL_MS;
    const deadline = Date.now() + (options.maxWaitMs ?? ANTIVIRUS_UNINSTALL_WAIT_MAX_MS);

    this.waiting.add(itemId);

    void (async () => {
      try {
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, pollMs));

          if (!this.running.has(itemId) && this.startUninstall(ctx, onFailure)) {
            this.logger.log(`Antivirus removal of item ${itemId} started after the running setup task finished`);

            return;
          }
        }

        const message = `Antivirus removal on deactivation given up for item ${itemId}: a setup task still runs`;

        this.logger.warn(message);
        onGiveUp?.(message);
      } finally {
        this.waiting.delete(itemId);
      }
    })();

    return 'waiting';
  }

  async install(
    ctx: { subscriptionId: string; subscriptionItemId?: string },
    scannerMode: AntivirusScannerModeSetting,
  ): Promise<void> {
    const item = await this.resolveItem(ctx);
    const script = buildAntivirusInstallScript({
      scannerMode,
      mirrorUrl: resolveAntivirusMirrorUrl(this.settings.databaseMirror),
    });
    const result = await this.host.run(item, script, {
      purpose: ANTIVIRUS_SETUP_PURPOSE,
      mode: 'durable',
      timeoutMs: SETUP_TIMEOUT_MS,
      waitForSshMs: REACHABLE_TIMEOUT_MS,
    });

    if (result.code !== 0 || !(result.stdout ?? '').includes(ANTIVIRUS_READY_MARKER)) {
      throw new Error(`ClamAV could not be installed on the host (exit ${result.code})`);
    }

    this.logger.log(`ClamAV is ready on item ${item.id}`);
  }

  async uninstall(ctx: { subscriptionId: string; subscriptionItemId?: string }): Promise<void> {
    const item = await this.resolveItem(ctx);
    const result = await this.host.run(item, buildAntivirusUninstallScript(), {
      purpose: ANTIVIRUS_SETUP_PURPOSE,
      mode: 'durable',
      timeoutMs: SETUP_TIMEOUT_MS,
    });

    if (result.code !== 0 || !(result.stdout ?? '').includes(ANTIVIRUS_UNINSTALLED_MARKER)) {
      throw new Error(`ClamAV could not be removed from the host (exit ${result.code})`);
    }

    this.logger.log(`ClamAV was removed from item ${item.id}`);
  }

  /** Add-on deactivation: scheduled scans stop, ClamAV stays (best effort; an unreachable host is skipped). */
  async disableSchedule(ctx: { subscriptionId: string; subscriptionItemId?: string }): Promise<void> {
    const item = await this.resolveItem(ctx);

    if (!(await this.host.canReach(item))) {
      this.logger.log(`Skipping antivirus schedule removal for item ${item.id}: host not reachable`);

      return;
    }

    await this.host.run(item, buildAntivirusDisableScheduleScript(), {
      purpose: ANTIVIRUS_SETUP_PURPOSE,
      mode: 'durable',
      timeoutMs: DISABLE_TIMEOUT_MS,
    });
  }

  private startTask(
    ctx: { subscriptionId: string; subscriptionItemId?: string },
    task: AntivirusSetupTask,
    run: () => Promise<void>,
    onFailure?: (error: unknown) => Promise<void> | void,
  ): boolean {
    const itemId = ctx.subscriptionItemId;

    if (!itemId || this.running.has(itemId)) {
      return false;
    }

    this.running.set(itemId, task);
    void run()
      .catch(async (error: unknown) => {
        this.logger.warn(
          `Antivirus ${task} failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await onFailure?.(error);
      })
      .finally(() => this.running.delete(itemId));

    return true;
  }

  private async resolveItem(ctx: { subscriptionId: string; subscriptionItemId?: string }): Promise<ServiceRecord> {
    if (!ctx.subscriptionItemId) {
      throw new Error('Antivirus setup needs the service item');
    }

    const item = await this.services.findByIdAndSubscriptionId(ctx.subscriptionItemId, ctx.subscriptionId);

    if (!item) {
      throw new Error('Antivirus setup needs the service, which is not available yet');
    }

    return item;
  }
}
