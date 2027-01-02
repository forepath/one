import {
  defineJob,
  enabledBySetting,
  type FoundPayload,
  type JobFinder,
  type JobRunner,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { PriceRecalcJobHandler } from '../services/price-recalc.job-handler';

export interface PriceRecalcPayload {
  tenantId: string;
  runDate: string;
}

export const isPriceRecalcEnabled = enabledBySetting('BILLING_PRICE_RECALC_ENABLED', true);

/** The calendar day of the run in the time zone of its schedule, as `YYYY-MM-DD`. */
export function resolvePriceRecalcRunDate(reference = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.BILLING_PRICE_RECALC_TIMEZONE ?? 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(reference);
}

@Injectable()
export class PriceRecalcFinder implements JobFinder<FoundPayload<PriceRecalcPayload>> {
  async find(): Promise<Array<FoundPayload<PriceRecalcPayload>>> {
    return isPriceRecalcEnabled() ? [{ runDate: resolvePriceRecalcRunDate() }] : [];
  }
}

@Injectable()
export class PriceRecalcRunner implements JobRunner<PriceRecalcPayload> {
  constructor(private readonly handler: PriceRecalcJobHandler) {}

  async run({ tenantId, runDate }: PriceRecalcPayload): Promise<void> {
    if (isPriceRecalcEnabled()) {
      await this.handler.processTenant(tenantId, runDate);
    }
  }
}

/** Calculates the prices of a tenant every night. Anything somebody waits for goes first. */
export const priceRecalcJob = defineJob<PriceRecalcPayload>({
  name: 'price-recalc',
  queue: 'billing',
  schedule: {
    cron: '0 0 * * *',
    setting: 'BILLING_PRICE_RECALC_CRON',
    tz: 'Europe/Berlin',
    tzSetting: 'BILLING_PRICE_RECALC_TIMEZONE',
    enabled: isPriceRecalcEnabled,
  },
  per: 'tenant',
  find: PriceRecalcFinder,
  run: PriceRecalcRunner,
  id: ({ tenantId, runDate }) => ['price-recalc', 'tenant', tenantId, runDate],
  lock: ({ tenantId }) => `plan-prices:${tenantId}`,
  timeout: '2h',
  priority: 10,
  freshSettings: true,
  visible: ['runDate'],
});
