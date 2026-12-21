import { Injectable } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import type { ContributorJobContext } from '../../../utils/contributor-job.types';
import { ANTIVIRUS_MODULE_KEY } from '../constants/antivirus.constants';

import { tryResolvePublicIp } from './antivirus-host.service';
import { AntivirusService } from './antivirus.service';

const DEFAULT_CONCURRENCY = 3;
const MAX_CONCURRENCY = 64;

/** Collect job of the Antivirus add-on: status, finished (also scheduled) scans and retention of every service. */
@Injectable()
export class AntivirusCollectService {
  constructor(
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly antivirusService: AntivirusService,
  ) {}

  async collectTenant(ctx: ContributorJobContext): Promise<void> {
    void ctx;
    // Retention runs tenant-wide first: scans of services whose add-on or subscription ended go as well.
    await this.antivirusService.pruneTenant();

    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithSshKey();
    const eligible = await this.filterEligible(items);

    await mapWithConcurrency(eligible, parseAntivirusConcurrency(), async (item) => {
      try {
        await this.antivirusService.collectItem(item);
      } catch (error: unknown) {
        await this.antivirusService.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });
  }

  private async filterEligible(items: SubscriptionItemEntity[]): Promise<SubscriptionItemEntity[]> {
    const cache = new Map<string, boolean>();
    const eligible: SubscriptionItemEntity[] = [];

    for (const item of items) {
      if (!item.providerReference?.trim() || !item.sshPrivateKey || !tryResolvePublicIp(item)) {
        continue;
      }

      let active = cache.get(item.subscriptionId);

      if (active === undefined) {
        const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(item.subscriptionId);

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

export function parseAntivirusConcurrency(raw = process.env.BILLING_ANTIVIRUS_COLLECT_CONCURRENCY): number {
  const parsed = raw?.trim() ? Number.parseInt(raw.trim(), 10) : DEFAULT_CONCURRENCY;

  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_CONCURRENCY;
  }

  return Math.min(Math.trunc(parsed), MAX_CONCURRENCY);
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
