import { Injectable, Logger } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { ANTIVIRUS_SETUP_PURPOSE, type AntivirusScannerModeSetting } from '../constants/antivirus.constants';
import {
  ANTIVIRUS_READY_MARKER,
  ANTIVIRUS_UNINSTALLED_MARKER,
  buildAntivirusDisableScheduleScript,
  buildAntivirusInstallScript,
  buildAntivirusUninstallScript,
} from '../utils/antivirus-scripts.utils';

import { AntivirusHostService } from './antivirus-host.service';

/** Cloud-init of a fresh server plus the first signature download can take a while. */
const REACHABLE_TIMEOUT_MS = 10 * 60_000;
const SETUP_TIMEOUT_MS = 25 * 60_000;
const DISABLE_TIMEOUT_MS = 60_000;
/**
 * freshclam `PrivateMirror`: https with host, optional port and optional path only, no credentials (re-checked; the
 * setting has the same pattern).
 */
const MIRROR_URL_PATTERN = /^https:\/\/[A-Za-z0-9.-]{1,253}(?::\d{1,5})?(?:\/[A-Za-z0-9._~/-]*)?$/;

export function resolveAntivirusMirrorUrl(raw = process.env.BILLING_ANTIVIRUS_DATABASE_MIRROR): string | null {
  const value = raw?.trim() ?? '';

  // The URL ends up in the install script: it is only returned when the whole value matches the pattern.
  if (value.length <= 512 && MIRROR_URL_PATTERN.test(value)) {
    return value;
  }

  return null;
}

export type AntivirusSetupTask = 'install' | 'uninstall';

/** Waiting for a running setup task before the removal on deactivation: poll interval and longest wait. */
export const ANTIVIRUS_UNINSTALL_WAIT_POLL_MS = 15_000;
export const ANTIVIRUS_UNINSTALL_WAIT_MAX_MS = 45 * 60_000;

/** Result of {@link AntivirusSetupService.startUninstallWhenIdle}. */
export type AntivirusUninstallSchedule = 'started' | 'waiting' | 'already-waiting' | 'none';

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
    private readonly items: SubscriptionItemsRepository,
    private readonly host: AntivirusHostService,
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
  ) {
    const item = await this.resolveItem(ctx);
    const script = buildAntivirusInstallScript({ scannerMode, mirrorUrl: resolveAntivirusMirrorUrl() });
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

  async uninstall(ctx: { subscriptionId: string; subscriptionItemId?: string }) {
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

  private async resolveItem(ctx: {
    subscriptionId: string;
    subscriptionItemId?: string;
  }): Promise<SubscriptionItemEntity> {
    if (!ctx.subscriptionItemId) {
      throw new Error('Antivirus setup needs the service item');
    }

    const item = await this.items.findByIdAndSubscriptionId(ctx.subscriptionItemId, ctx.subscriptionId);

    if (!item) {
      throw new Error('Antivirus setup needs the service, which is not available yet');
    }

    return item;
  }
}
