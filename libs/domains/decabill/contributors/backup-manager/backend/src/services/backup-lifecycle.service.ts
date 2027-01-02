import {
  ADDON_CATALOG,
  type AddonCatalogApi,
  type AddonGuardContext,
  type AddonGuardResult,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { BACKUP_CONFIG_UNINSTALL } from '../constants/backup-manager.constants';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import type { BackupAddonContext } from '../types/backup-access.types';
import { backupServiceName, isTruthy } from '../utils/backup-access.utils';

import { BackupPlansService } from './backup-plans.service';
import { BackupSetupService } from './backup-setup.service';
import { BackupQueueService } from './worker/backup-queue.service';

/** Start and end of the add-on on a service. */
@Injectable()
export class BackupLifecycleService {
  private readonly logger = new Logger(BackupLifecycleService.name);

  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly items: ServicesApi,
    @Inject(ADDON_CATALOG) private readonly addons: AddonCatalogApi,
    private readonly planRows: BackupPlansRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly plans: BackupPlansService,
    private readonly queue: BackupQueueService,
    private readonly setup: BackupSetupService,
  ) {}

  /** Nightly backups start on their own; the tools are installed in the background. */
  async provision(ctx: BackupAddonContext): Promise<void> {
    const subscription = await this.subscriptions.findById(ctx.subscriptionId);
    const item = ctx.subscriptionItemId
      ? await this.items.findByIdAndSubscriptionId(ctx.subscriptionItemId, ctx.subscriptionId)
      : null;

    if (!subscription || !item) throw new Error('Backups need the service, which is not available yet');

    await this.plans.createDefaultPlan({
      subscription,
      item,
      ownerUserId: subscription.userId,
      serviceName: backupServiceName(item, subscription),
      modules: { containerManager: false, applicationStore: false },
    });
    void this.setup.install(item);
  }

  /** A running restore changes the server: the add-on stays until it is done. */
  async canDeactivate(ctx: AddonGuardContext): Promise<AddonGuardResult> {
    if (
      !ctx.subscriptionItemId ||
      (await this.restores.countOpen({ subscriptionItemId: ctx.subscriptionItemId })) === 0
    ) {
      return { allowed: true };
    }

    return { allowed: false, code: 'backup_restore_running', message: 'A restore is running on this service' };
  }

  /**
   * Plans end with the add-on, made backups stay listed and restorable. The tools stay on the server unless the catalog
   * add-on says otherwise (read live: the order-time copy could have been filled by a customer).
   */
  async teardown(ctx: BackupAddonContext & { teardownReason?: string }): Promise<void> {
    const itemId = ctx.subscriptionItemId;

    if (!itemId) return;

    for (const status of ['queued', 'running'] as const) {
      for (const run of await this.runs.listByStatus(status)) {
        if (run.subscriptionItemId === itemId) await this.queue.cancelRun(run);
      }
    }

    for (const plan of await this.planRows.listByItem(itemId)) await this.plans.end(plan);

    if (ctx.teardownReason === 'subscription-teardown') return;

    const defaults = await this.addons
      .findById(ctx.addonId)
      .then((addon) => addon?.configDefaultValues)
      .catch(() => null);
    const item = await this.items.findByIdAndSubscriptionId(itemId, ctx.subscriptionId);

    if (item && isTruthy(defaults?.[BACKUP_CONFIG_UNINSTALL])) {
      void this.setup
        .uninstall(item)
        .catch((error: unknown) => this.logger.warn(`Removing the backup tools failed: ${String(error)}`));
    }
  }
}
