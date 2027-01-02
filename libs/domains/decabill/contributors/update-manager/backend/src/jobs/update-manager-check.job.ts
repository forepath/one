import {
  type ContributorJobContext,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { UPDATE_MANAGER_SETTINGS } from '../constants/update-manager.settings';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';
import { UpdateManagerFailuresService } from '../services/update-manager-failures.service';
import { UpdateManagerHostService } from '../services/update-manager-host.service';
import { UpdateManagerStatusService } from '../services/update-manager-status.service';
import { hasActiveUpdateManager } from '../utils/update-manager-addon.utils';
import { forEachWithLimit } from '../utils/update-manager-concurrency.utils';

const DAY_MS = 86_400_000;

/** Reads the state of every service with the add-on and removes old tasks. */
@Injectable()
export class UpdateManagerCheckJob implements ContributorJobHandler<ContributorJobContext> {
  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly host: UpdateManagerHostService,
    private readonly runs: UpdateManagerRunsRepository,
    private readonly status: UpdateManagerStatusService,
    private readonly failures: UpdateManagerFailuresService,
    @Inject(UPDATE_MANAGER_SETTINGS.token) private readonly settings: SettingsOf<typeof UPDATE_MANAGER_SETTINGS>,
  ) {}

  async run(ctx: ContributorJobContext): Promise<void> {
    const retentionDays = this.settings.runRetentionDays;

    await this.runs.deleteFinishedBefore(new Date(ctx.now.getTime() - retentionDays * DAY_MS));

    await forEachWithLimit(await this.listEligible(), this.settings.checkConcurrency, async (item) => {
      try {
        await this.status.checkItem(item, retentionDays);
      } catch (error: unknown) {
        await this.failures.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });
  }

  private async listEligible(): Promise<ServiceRecord[]> {
    const activeBySubscription = new Map<string, boolean>();
    const eligible: ServiceRecord[] = [];

    for (const item of await this.services.findLiveProvisionedWithSshKey()) {
      let active = activeBySubscription.get(item.subscriptionId);

      if (active === undefined) {
        active = hasActiveUpdateManager(await this.subscriptionAddons.findActiveBySubscriptionId(item.subscriptionId));
        activeBySubscription.set(item.subscriptionId, active);
      }

      if (active && (await this.host.canExecute(item))) {
        eligible.push(item);
      }
    }

    return eligible;
  }
}
