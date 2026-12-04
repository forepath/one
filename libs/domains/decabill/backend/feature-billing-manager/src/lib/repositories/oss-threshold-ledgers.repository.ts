import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { OssThresholdLedgerEntity } from '../entities/oss-threshold-ledger.entity';

export interface OssLedgerAdjustment {
  previous: number;
  next: number;
  thresholdEur: number;
  thresholdExceededAt: Date | null;
}

/** Cross-border B2C net amount that is not yet in the EUR total (no exchange rate when it was recorded). */
export interface OssPendingAmount {
  id: string;
  calendarYear: number;
  invoiceId: string;
  currency: string;
  /** In `currency`; negative for a reversal of an invoice that was counted. */
  amount: number;
  /** Issue date of the invoice (conversion date), YYYY-MM-DD. */
  onDate: string;
}

@Injectable()
export class OssThresholdLedgersRepository {
  constructor(
    @InjectRepository(OssThresholdLedgerEntity)
    private readonly repository: Repository<OssThresholdLedgerEntity>,
  ) {}

  async findOrCreate(tenantId: string, calendarYear: number): Promise<OssThresholdLedgerEntity> {
    const existing = await this.repository.findOne({ where: { tenantId, calendarYear } });

    if (existing) {
      return existing;
    }

    const thresholdEur = this.parseThreshold();
    const entity = this.repository.create({
      tenantId,
      calendarYear,
      crossBorderB2cNetTotal: 0,
      thresholdEur,
    });

    return await this.repository.save(entity);
  }

  /**
   * Atomically adds `delta` (negative on voids / credit notes) to the year's cross-border B2C total and returns
   * the totals before and after (no lost updates under concurrent issuance).
   */
  async adjustTotal(
    tenantId: string,
    calendarYear: number,
    delta: number,
    manager: EntityManager = this.repository.manager,
  ): Promise<OssLedgerAdjustment> {
    const rows: Array<{ total: string; threshold_eur: string; threshold_exceeded_at: Date | null }> =
      await manager.query(
        `
          INSERT INTO billing_oss_threshold_ledgers (tenant_id, calendar_year, cross_border_b2c_net_total, threshold_eur)
          VALUES ($1, $2, GREATEST($3::numeric, 0), $4)
          ON CONFLICT (tenant_id, calendar_year)
          DO UPDATE SET cross_border_b2c_net_total =
            GREATEST(billing_oss_threshold_ledgers.cross_border_b2c_net_total + $3::numeric, 0),
            updated_at = now()
          RETURNING cross_border_b2c_net_total AS total, threshold_eur, threshold_exceeded_at
        `,
        [tenantId, calendarYear, delta, this.parseThreshold()],
      );
    const row = rows[0];
    const next = Math.round(Number(row.total) * 100) / 100;

    return {
      previous: Math.round((next - delta) * 100) / 100,
      next,
      thresholdEur: Number(row.threshold_eur),
      thresholdExceededAt: row.threshold_exceeded_at ? new Date(row.threshold_exceeded_at) : null,
    };
  }

  /**
   * Latest EUR reference rate (units of `currency` per 1 EUR) on or before `onDate`, regardless of its age (a manual
   * rate wins over the ECB rate of the same day). The OSS ledger is a legal EUR tracking that must never block an
   * invoice, so an old rate is better than none; the caller warns when it is stale.
   */
  async findEurRate(currency: string, onDate: string): Promise<{ rate: number; rateDate: string } | null> {
    const rows: Array<{ rate: string; rate_date: string }> = await this.repository.manager.query(
      `
        SELECT rate, to_char(rate_date, 'YYYY-MM-DD') AS rate_date
        FROM billing_accounting_fx_rates
        WHERE currency = UPPER($1) AND rate_date <= $2::date
        ORDER BY rate_date DESC, (source = 'manual') DESC
        LIMIT 1
      `,
      [currency, onDate],
    );
    const rate = Number(rows[0]?.rate);

    return rows[0] && Number.isFinite(rate) && rate > 0 ? { rate, rateDate: rows[0].rate_date } : null;
  }

  /**
   * Parks an amount that could not be converted to EUR (no rate at all for its currency). Negative amounts are
   * reversals of an invoice that was converted. One row per invoice; repeated calls add up.
   */
  async addPending(params: {
    tenantId: string;
    calendarYear: number;
    invoiceId: string;
    currency: string;
    amount: number;
    onDate: string;
  }): Promise<void> {
    await this.repository.manager.query(
      `
        INSERT INTO billing_oss_threshold_pending (tenant_id, calendar_year, invoice_id, currency, amount, on_date)
        VALUES ($1, $2, $3, UPPER($4), $5::numeric, $6::date)
        ON CONFLICT (tenant_id, invoice_id)
        DO UPDATE SET amount = billing_oss_threshold_pending.amount + EXCLUDED.amount, updated_at = now()
      `,
      [params.tenantId, params.calendarYear, params.invoiceId, params.currency, params.amount, params.onDate],
    );
    await this.deleteSettledPending(params.tenantId, params.invoiceId);
  }

  /**
   * Reverses (part of) a parked amount of an invoice that was never counted. Returns false when the invoice has no
   * parked amount (it was converted and counted, so the caller reverses the EUR total instead).
   */
  async reducePending(tenantId: string, invoiceId: string, amount: number): Promise<boolean> {
    const rows: Array<{ id: string }> = await this.repository.manager.query(
      `
        UPDATE billing_oss_threshold_pending SET amount = amount - $3::numeric, updated_at = now()
        WHERE tenant_id = $1 AND invoice_id = $2 AND amount > 0
        RETURNING id
      `,
      [tenantId, invoiceId, amount],
    );

    if (rows.length === 0) {
      return false;
    }

    await this.deleteSettledPending(tenantId, invoiceId);

    return true;
  }

  async listPending(tenantId: string): Promise<OssPendingAmount[]> {
    const rows: Array<{
      id: string;
      calendar_year: number;
      invoice_id: string;
      currency: string;
      amount: string;
      on_date: string;
    }> = await this.repository.manager.query(
      `
        SELECT id, calendar_year, invoice_id, currency, amount, to_char(on_date, 'YYYY-MM-DD') AS on_date
        FROM billing_oss_threshold_pending
        WHERE tenant_id = $1
        ORDER BY on_date, created_at
      `,
      [tenantId],
    );

    return rows.map((row) => ({
      id: row.id,
      calendarYear: Number(row.calendar_year),
      invoiceId: row.invoice_id,
      currency: row.currency,
      amount: Number(row.amount),
      onDate: row.on_date,
    }));
  }

  /**
   * Moves a parked amount into the year's EUR total in one transaction (the row is claimed by deleting it, so
   * concurrent catch-ups count it once). Returns null when another catch-up claimed it first.
   */
  async applyPending(
    tenantId: string,
    pendingId: string,
    calendarYear: number,
    eurAmount: number,
  ): Promise<OssLedgerAdjustment | null> {
    return await this.repository.manager.transaction(async (manager) => {
      const claimed: Array<{ id: string }> = await manager.query(
        `DELETE FROM billing_oss_threshold_pending WHERE id = $1 AND tenant_id = $2 RETURNING id`,
        [pendingId, tenantId],
      );

      if (!claimed.length) {
        return null;
      }

      return await this.adjustTotal(tenantId, calendarYear, eurAmount, manager);
    });
  }

  async markThresholdExceeded(tenantId: string, calendarYear: number, at: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(OssThresholdLedgerEntity)
      .set({ thresholdExceededAt: at })
      .where('tenant_id = :tenantId AND calendar_year = :calendarYear AND threshold_exceeded_at IS NULL', {
        tenantId,
        calendarYear,
      })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async save(entity: OssThresholdLedgerEntity): Promise<OssThresholdLedgerEntity> {
    return await this.repository.save(entity);
  }

  private async deleteSettledPending(tenantId: string, invoiceId: string): Promise<void> {
    await this.repository.manager.query(
      `DELETE FROM billing_oss_threshold_pending WHERE tenant_id = $1 AND invoice_id = $2 AND ABS(amount) < 0.005`,
      [tenantId, invoiceId],
    );
  }

  private parseThreshold(): number {
    const raw = process.env.BILLING_OSS_THRESHOLD_EUR;
    const parsed = raw !== undefined ? Number(raw) : 10_000;

    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10_000;
  }
}
