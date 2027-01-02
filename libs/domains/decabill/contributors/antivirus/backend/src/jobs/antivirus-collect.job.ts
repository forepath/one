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

import { ANTIVIRUS_MODULE_KEY } from '../constants/antivirus.constants';
import { ANTIVIRUS_SETTINGS } from '../constants/antivirus.settings';
import { AntivirusService } from '../services/antivirus.service';
import { tryResolvePublicIp } from '../utils/antivirus-host.utils';

/** Collect job of the Antivirus add-on: status, finished (also scheduled) scans and retention of every service. */
@Injectable()
export class AntivirusCollectJob implements ContributorJobHandler<ContributorJobContext> {
  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly antivirus: AntivirusService,
    @Inject(ANTIVIRUS_SETTINGS.token) private readonly settings: SettingsOf<typeof ANTIVIRUS_SETTINGS>,
  ) {}

  async run(): Promise<void> {
    // Retention runs tenant-wide first: scans of services whose add-on or subscription ended go as well.
    await this.antivirus.pruneTenant();

    const items = await this.services.findLiveProvisionedWithSshKey();
    const eligible = await this.filterEligible(items);

    await mapWithConcurrency(eligible, this.settings.collectConcurrency, async (item) => {
      try {
        await this.antivirus.collectItem(item);
      } catch (error: unknown) {
        await this.antivirus.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });
  }

  private async filterEligible(items: ServiceRecord[]): Promise<ServiceRecord[]> {
    const cache = new Map<string, boolean>();
    const eligible: ServiceRecord[] = [];

    for (const item of items) {
      if (!item.providerReference?.trim() || !item.sshPrivateKey || !tryResolvePublicIp(item)) {
        continue;
      }

      let active = cache.get(item.subscriptionId);

      if (active === undefined) {
        const rows = await this.subscriptionAddons.findActiveBySubscriptionId(item.subscriptionId);

        active = rows.some(
          (row) =>
            row.status === 'active' &&
            row.addon?.implementationType === 'module' &&
            row.addon.moduleKey === ANTIVIRUS_MODULE_KEY,
        );
        cache.set(item.subscriptionId, active);
      }

      if (active) {
        eligible.push(item);
      }
    }

    return eligible;
  }
}

async function mapWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const n = Math.max(1, Math.min(limit, items.length));

  if (items.length === 0) return;

  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const current = next;

        next += 1;
        await worker(items[current]);
      }
    }),
  );
}
