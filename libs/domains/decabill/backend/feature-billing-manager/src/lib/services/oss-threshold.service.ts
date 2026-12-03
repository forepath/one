import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { addDays } from '../accounting/utils/accounting-date.util';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { OssLedgerAdjustment, OssThresholdLedgersRepository } from '../repositories/oss-threshold-ledgers.repository';

/** Rates older than this are still used for the OSS total, but logged (the accounting limit for postings). */
const STALE_RATE_DAYS = 14;

export interface OssThresholdDecision {
  /** True when destination-country VAT (OSS) should apply. */
  ossDestinationApplies: boolean;
  crossBorderB2cNetTotal: number;
  thresholdEur: number;
  thresholdExceeded: boolean;
  registeredOverride: boolean;
  /**
   * Cross-border sales not yet in the EUR total because no exchange rate exists for their currency (original
   * currency, per currency). They are added as soon as a rate is available.
   */
  pendingUnconverted: Array<{ currency: string; amount: number }>;
}

/** Net amount of an invoice in its own currency (converted to EUR at `at`, the invoice's issue date). */
export interface OssNetAmount {
  netAmount: number;
  /** ISO 4217 code of `netAmount`; EUR when omitted. */
  currency?: string | null;
  /** Invoice the amount belongs to (keeps unconvertible amounts per invoice until a rate exists). */
  invoiceId?: string;
  tenantId?: string;
}

@Injectable()
export class OssThresholdService {
  private readonly logger = new Logger(OssThresholdService.name);

  constructor(
    private readonly ledgersRepository: OssThresholdLedgersRepository,
    private readonly notifications: BillingNotificationPublisher,
  ) {}

  isOssRegisteredOverride(): boolean {
    const raw = (process.env.BILLING_OSS_REGISTERED ?? '').trim().toLowerCase();

    return raw === 'true' || raw === '1';
  }

  async getDecision(params?: { tenantId?: string; at?: Date }): Promise<OssThresholdDecision> {
    if (this.isOssRegisteredOverride()) {
      return {
        ossDestinationApplies: true,
        crossBorderB2cNetTotal: 0,
        thresholdEur: 10_000,
        thresholdExceeded: true,
        registeredOverride: true,
        pendingUnconverted: [],
      };
    }

    const tenantId = params?.tenantId ?? getTenantIdOrDefault() ?? 'unified';
    const year = (params?.at ?? new Date()).getUTCFullYear();
    const pendingUnconverted = await this.catchUpPending(tenantId, year);
    const ledger = await this.ledgersRepository.findOrCreate(tenantId, year);
    const total = Number(ledger.crossBorderB2cNetTotal);
    const threshold = Number(ledger.thresholdEur);
    const exceeded = total >= threshold || Boolean(ledger.thresholdExceededAt);

    return {
      ossDestinationApplies: exceeded,
      crossBorderB2cNetTotal: total,
      thresholdEur: threshold,
      thresholdExceeded: exceeded,
      registeredOverride: false,
      pendingUnconverted,
    };
  }

  /**
   * Record net amount for an EU cross-border B2C (non-reverse-charge) invoice.
   * Call after issue when the supply is EU issuer → other EU country and not reverse charge.
   *
   * The threshold is a legal EUR limit: amounts in another currency are converted to EUR at the issue date (`at`)
   * with the latest rate on or before it, however old (warning when older than 14 days). Without any rate the amount
   * is parked per invoice (error log) and added once a rate exists; issuing never fails because of a missing rate.
   */
  async recordCrossBorderB2cNet(params: OssNetAmount & { at?: Date }): Promise<OssThresholdDecision> {
    if (this.isOssRegisteredOverride() || params.netAmount <= 0) {
      return this.getDecision(params);
    }

    const tenantId = params.tenantId ?? getTenantIdOrDefault() ?? 'unified';
    const at = params.at ?? new Date();
    const year = at.getUTCFullYear();
    const eur = await this.toEur(params.netAmount, params.currency, at, params.invoiceId);

    if (eur === null) {
      await this.park(tenantId, year, params, params.netAmount, at);

      return await this.getDecision({ tenantId, at });
    }

    const adjustment = await this.ledgersRepository.adjustTotal(tenantId, year, eur);
    const ledger = await this.afterIncrease(tenantId, year, adjustment, at);

    return {
      ossDestinationApplies: adjustment.next >= adjustment.thresholdEur || Boolean(ledger.thresholdExceededAt),
      crossBorderB2cNetTotal: adjustment.next,
      thresholdEur: adjustment.thresholdEur,
      thresholdExceeded: adjustment.next >= adjustment.thresholdEur || Boolean(ledger.thresholdExceededAt),
      registeredOverride: false,
      pendingUnconverted: [],
    };
  }

  /**
   * Takes a voided invoice / credit note out of the cross-border B2C total of the year it was counted in. Once
   * the threshold was crossed the year stays on destination rates (no switching back mid-year). Foreign currency is
   * converted at the original invoice's issue date (`at`), so add and reversal cancel out; a still parked invoice
   * amount is reduced instead.
   */
  async reverseCrossBorderB2cNet(params: OssNetAmount & { at: Date }): Promise<void> {
    if (this.isOssRegisteredOverride() || params.netAmount <= 0) {
      return;
    }

    const tenantId = params.tenantId ?? getTenantIdOrDefault() ?? 'unified';
    const year = params.at.getUTCFullYear();

    if (
      params.invoiceId &&
      !this.isEur(params.currency) &&
      (await this.ledgersRepository.reducePending(tenantId, params.invoiceId, params.netAmount))
    ) {
      return;
    }

    const eur = await this.toEur(params.netAmount, params.currency, params.at, params.invoiceId);

    if (eur === null) {
      await this.park(tenantId, year, params, -params.netAmount, params.at);

      return;
    }

    await this.ledgersRepository.adjustTotal(tenantId, year, -eur);
  }

  /** Adds parked amounts whose currency has a rate by now; returns what is still parked for `year`. */
  private async catchUpPending(tenantId: string, year: number): Promise<Array<{ currency: string; amount: number }>> {
    const pending = await this.ledgersRepository.listPending(tenantId);
    const remaining = new Map<string, number>();

    for (const row of pending) {
      const eur = await this.toEur(row.amount, row.currency, new Date(`${row.onDate}T12:00:00Z`), row.invoiceId, true);

      if (eur === null) {
        if (row.calendarYear === year) {
          remaining.set(row.currency, roundCents((remaining.get(row.currency) ?? 0) + row.amount));
        }

        continue;
      }

      const adjustment = await this.ledgersRepository.applyPending(tenantId, row.id, row.calendarYear, eur);

      if (adjustment) {
        this.logger.log(
          `OSS threshold: added parked ${row.currency} ${row.amount.toFixed(2)} of invoice ${row.invoiceId} as EUR ${eur.toFixed(2)}`,
        );

        if (eur > 0) {
          await this.afterIncrease(tenantId, row.calendarYear, adjustment, new Date());
        }
      }
    }

    return [...remaining.entries()]
      .filter(([, amount]) => amount !== 0)
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => a.currency.localeCompare(b.currency));
  }

  /** Marks the year and publishes once when an increase crossed the threshold. */
  private async afterIncrease(
    tenantId: string,
    year: number,
    adjustment: OssLedgerAdjustment,
    at: Date,
  ): Promise<{ thresholdExceededAt: Date | null }> {
    const { previous, next, thresholdEur: threshold, thresholdExceededAt } = adjustment;
    const wasExceeded = previous >= threshold || Boolean(thresholdExceededAt);
    const ledger = { thresholdExceededAt };

    if (!wasExceeded && next >= threshold && (await this.ledgersRepository.markThresholdExceeded(tenantId, year, at))) {
      ledger.thresholdExceededAt = at;
      this.notifications.publish('oss.threshold_exceeded', {
        tenantId,
        calendarYear: year,
        crossBorderB2cNetTotal: next,
        thresholdEur: threshold,
      });
    }

    return ledger;
  }

  /** `amount` in EUR at `at` (latest rate on or before it, any age), cent-rounded; null without any rate. */
  private async toEur(
    amount: number,
    currency: string | null | undefined,
    at: Date,
    invoiceId: string | undefined,
    quiet = false,
  ): Promise<number | null> {
    const cur = currency?.trim().toUpperCase();

    if (!cur || cur === 'EUR') {
      return roundCents(amount);
    }

    const onDate = at.toISOString().slice(0, 10);
    const rate = await this.ledgersRepository.findEurRate(cur, onDate);

    if (!rate) {
      if (!quiet) {
        this.logger.error(
          `OSS threshold: no ${cur} exchange rate on or before ${onDate} (invoice ${invoiceId ?? 'unknown'}); ${cur} ${amount.toFixed(2)} is kept apart until a rate exists`,
        );
      }

      return null;
    }

    if (rate.rateDate < addDays(onDate, -STALE_RATE_DAYS)) {
      this.logger.warn(
        `OSS threshold: using the ${cur} rate of ${rate.rateDate} for ${onDate} (invoice ${invoiceId ?? 'unknown'}); no more recent rate`,
      );
    }

    return roundCents(amount / rate.rate);
  }

  private async park(tenantId: string, year: number, params: OssNetAmount, amount: number, at: Date): Promise<void> {
    if (!params.invoiceId) {
      this.logger.error(
        `OSS threshold: ${params.currency} ${Math.abs(amount).toFixed(2)} without invoice reference could not be converted and is not counted`,
      );

      return;
    }

    await this.ledgersRepository.addPending({
      tenantId,
      calendarYear: year,
      invoiceId: params.invoiceId,
      currency: (params.currency ?? 'EUR').trim().toUpperCase(),
      amount,
      onDate: at.toISOString().slice(0, 10),
    });
  }

  private isEur(currency: string | null | undefined): boolean {
    return !currency?.trim() || currency.trim().toUpperCase() === 'EUR';
  }
}

function roundCents(value: number): number {
  const cents = Math.round(Math.abs(value) * 100);

  return (value < 0 ? -cents : cents) / 100;
}
