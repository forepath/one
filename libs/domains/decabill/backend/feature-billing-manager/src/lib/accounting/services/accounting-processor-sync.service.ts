import { createHash } from 'crypto';

import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, In, IsNull } from 'typeorm';

import { SettlementDocumentType, SettlementType } from '../../constants/settlement.constants';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';
import type { ProcessorBalanceTransaction } from '../../payment-processors/payment-processor.interface';
import { AccountingAccountRole as R } from '../constants/accounting.constants';
import { AccountingBankImportEntity } from '../entities/accounting-bank-import.entity';
import { AccountingBankTransactionEntity } from '../entities/accounting-bank-transaction.entity';
import { AccountingFinancialAccountEntity } from '../entities/accounting-financial-account.entity';

import { AccountingChartService } from './accounting-chart.service';
import { AccountingConfigService } from './accounting-config.service';
import { AccountingFiscalYearService } from './accounting-fiscal-year.service';
import { AccountingReconciliationService } from './accounting-reconciliation.service';

const MAX_PAGES_PER_RUN = 20;

/** `syncCursor` is `<ms>` or, while a backlog is being paged, `<ms>|<resumeAfterId>|<newestSeenMs>`. */
export function parseSyncCursor(
  raw: string | null | undefined,
  startDate: string,
): { cursorMs: number; resumeAfter: string | null; pendingNewestMs: number | null } {
  const fallback = new Date(`${startDate}T00:00:00Z`).getTime();
  const [ms, resumeAfter, newest] = (raw ?? '').split('|');
  const cursorMs = Number(ms);

  return {
    cursorMs: Number.isFinite(cursorMs) && cursorMs > 0 ? cursorMs : fallback,
    resumeAfter: resumeAfter || null,
    pendingNewestMs: newest && Number.isFinite(Number(newest)) ? Number(newest) : null,
  };
}

/**
 * Automatic processor accounting for processors with a balance API (Stripe): charges, fees, refunds and payouts
 * land on the processor's financial (clearing) account. Charges/refunds already settled by webhooks are only
 * marked as reconciled; fees are booked to payment fees; payouts move to cash in transit, where the bank's payout
 * line clears them.
 *
 * Every settlement currency has its own financial account: an account syncs the movements in its currency, and a
 * movement in a currency without an account (same processor and owning tenant, active or not) creates one on first
 * use — a copy of the account that saw it (ledger account, processor, account number), named with the currency —
 * which then syncs from the accounting start. Its account bookings are converted into the functional currency at the
 * booking date (see `AccountingReconciliationService`).
 */
@Injectable()
export class AccountingProcessorSyncService {
  private readonly logger = new Logger(AccountingProcessorSyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AccountingConfigService,
    private readonly processors: PaymentProcessorFactory,
    private readonly reconciliation: AccountingReconciliationService,
    private readonly charts: AccountingChartService,
    private readonly fiscalYears: AccountingFiscalYearService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  async syncAll(): Promise<Array<{ accountId: string; imported: number; error?: string }>> {
    if (!this.config.isEnabled()) {
      return [];
    }

    const results: Array<{ accountId: string; imported: number; error?: string }> = [];
    const done = new Set<string>();

    // Second pass: accounts created for new settlement currencies during the first one.
    for (let pass = 0; pass < 2; pass += 1) {
      const accounts = (await this.findAccounts()).filter((account) => !done.has(account.id));

      for (const account of accounts) {
        done.add(account.id);
        results.push(await this.syncAndReport(account));
      }

      if (accounts.length === 0 || pass > 0) {
        break;
      }
    }

    return results;
  }

  /** Active accounts at payment providers; none while accounting is switched off. */
  async findAccountIds(): Promise<string[]> {
    return this.config.isEnabled() ? (await this.findAccounts()).map(({ id }) => id) : [];
  }

  /** Fetches the movements of one account. A failure is reported, and the next run tries again. */
  async syncAccountById(accountId: string): Promise<void> {
    const account = this.config.isEnabled()
      ? (await this.findAccounts()).find(({ id }) => id === accountId)
      : undefined;

    if (account) {
      await this.syncAndReport(account);
    }
  }

  private findAccounts(): Promise<AccountingFinancialAccountEntity[]> {
    return this.dataSource
      .getRepository(AccountingFinancialAccountEntity)
      .find({ where: { kind: 'processor', isActive: true } });
  }

  private async syncAndReport(
    account: AccountingFinancialAccountEntity,
  ): Promise<{ accountId: string; imported: number; error?: string }> {
    try {
      return { accountId: account.id, imported: await this.syncAccount(account) };
    } catch (error) {
      const message = (error as Error).message;

      this.logger.warn(`Processor sync for ${account.name} failed: ${message}`);

      try {
        // Generic code only: the processor's message stays in the log.
        this.notifications?.publishAccountingFinancialAccountSyncFailed(account, 'processor_sync_failed');
      } catch {
        // Webhooks are best effort.
      }

      return { accountId: account.id, imported: 0, error: message };
    }
  }

  async syncAccount(account: AccountingFinancialAccountEntity): Promise<number> {
    if (!account.processor) {
      return 0;
    }

    let processor;

    try {
      processor = this.processors.getProcessor(account.processor);
    } catch {
      return 0;
    }

    if (!processor.listBalanceTransactions) {
      return 0;
    }

    const state = parseSyncCursor(account.syncCursor, this.config.getConfig().startDate);
    // One second of overlap: the API filters by whole seconds; re-listed movements are skipped by the dedupe key.
    const createdAfter = new Date(state.cursorMs - 1000);
    const items: ProcessorBalanceTransaction[] = [];
    let startingAfter = state.resumeAfter ?? undefined;
    let truncated = false;
    let newestMs = state.pendingNewestMs ?? 0;
    const accountCurrency = (account.currency || 'EUR').toUpperCase();
    const otherCurrencies = new Set<string>();

    for (let page = 0; ; page += 1) {
      if (page >= MAX_PAGES_PER_RUN) {
        truncated = true;
        break;
      }

      const result = await processor.listBalanceTransactions({ createdAfter, startingAfter, limit: 100 });

      for (const item of result.items) {
        newestMs = Math.max(newestMs, item.created.getTime());
      }

      for (const item of result.items) {
        const currency = (item.currency || '').toUpperCase();

        if (currency === accountCurrency) {
          items.push(item);
        } else if (currency) {
          otherCurrencies.add(currency);
        }
      }

      if (!result.hasMore || result.items.length === 0) {
        break;
      }

      startingAfter = result.items[result.items.length - 1].id;
    }

    await this.ensureCurrencyAccounts(account, account.processor, otherCurrencies);

    // Newest first: when the page budget runs out, older movements are still pending. Keep the old cursor and resume
    // paging after the oldest movement seen; the cursor only moves forward once the backlog is fully listed.
    const nextCursor = truncated
      ? `${state.cursorMs}|${startingAfter ?? ''}|${newestMs}`
      : String(Math.max(state.cursorMs, newestMs));

    if (items.length === 0) {
      await this.dataSource
        .getRepository(AccountingFinancialAccountEntity)
        .update(account.id, { syncCursor: nextCursor, lastSyncedAt: new Date() });

      return 0;
    }

    items.sort((a, b) => a.created.getTime() - b.created.getTime());

    const importRecord = await this.dataSource.getRepository(AccountingBankImportEntity).save(
      this.dataSource.getRepository(AccountingBankImportEntity).create({
        tenantId: account.tenantId ?? null,
        financialAccountId: account.id,
        fileName: `${account.processor} API sync ${new Date().toISOString()}`,
        fileSha256: createHash('sha256')
          .update(items.map((i) => i.id).join(','))
          .digest('hex'),
        fileSize: 0,
        format: `api:${account.processor}`,
        status: 'processing',
      }),
    );
    const inserted: Array<{ id: string; item: ProcessorBalanceTransaction; part: 'gross' | 'fee' }> = [];

    for (const item of items) {
      // Gross movement and fee as separate lines so each is reconciled on its own.
      for (const part of ['gross', 'fee'] as const) {
        const amount = part === 'gross' ? item.amount : -item.fee;

        if (Math.round(amount * 100) === 0) {
          continue;
        }

        const rows: Array<{ id: string }> = await this.dataSource.query(
          `INSERT INTO billing_accounting_bank_transactions
             (financial_account_id, import_id, tenant_id, status, booking_date, value_date, amount, currency,
              booking_text, bank_reference, details, locator, dedupe_key, dedupe_ordinal, remittance, source_format)
           VALUES ($1,$2,$3,'booked',$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,'api')
           ON CONFLICT (financial_account_id, dedupe_key, dedupe_ordinal) DO NOTHING RETURNING id`,
          [
            account.id,
            importRecord.id,
            account.tenantId ?? null,
            toBookingDate(item.created),
            item.availableOn ? toBookingDate(item.availableOn) : null,
            amount.toFixed(2),
            account.currency,
            `${item.type}${part === 'fee' ? ' fee' : ''}`.slice(0, 255),
            `${item.id}${part === 'fee' ? ':fee' : ''}`,
            JSON.stringify([
              {
                processor: {
                  provider: account.processor,
                  chargeId: item.sourceId,
                  payoutId: item.payoutId,
                  gross: item.amount.toFixed(2),
                  fee: item.fee.toFixed(2),
                  net: item.net.toFixed(2),
                  merchantReference: item.invoiceId,
                  category: item.reportingCategory,
                },
              },
            ]),
            `api:${item.id}:${part}`,
            createHash('sha256').update(`${account.id}|api|${item.id}|${part}`).digest('hex'),
            item.description?.slice(0, 500) ?? null,
          ],
        );

        if (rows[0]) {
          inserted.push({ id: rows[0].id, item, part });
        }
      }
    }

    await this.dataSource.getRepository(AccountingFinancialAccountEntity).update(account.id, {
      syncCursor: nextCursor,
      lastSyncedAt: new Date(),
    });

    let matched = 0;

    try {
      for (const row of inserted) {
        if (await this.reconcile(account, row.id, row.item, row.part)) {
          matched += 1;
        }
      }
    } finally {
      // Rows are stored either way; unreconciled ones stay open in the banking inbox.
      await this.dataSource.getRepository(AccountingBankImportEntity).update(importRecord.id, {
        status: 'completed',
        transactionCount: inserted.length,
        matchedCount: matched,
        completedAt: new Date(),
      });
    }

    return inserted.length;
  }

  /**
   * Creates the financial account of each settlement currency that has none yet (same processor and owning tenant;
   * an existing inactive account counts, so a deactivated currency is not recreated).
   */
  private async ensureCurrencyAccounts(
    account: AccountingFinancialAccountEntity,
    processor: string,
    currencies: Set<string>,
  ): Promise<void> {
    const repo = this.dataSource.getRepository(AccountingFinancialAccountEntity);

    for (const currency of [...currencies].sort()) {
      if (!/^[A-Z]{3}$/.test(currency)) {
        continue;
      }

      const existing = await repo.findOne({
        where: {
          kind: 'processor',
          processor,
          currency,
          tenantId: account.tenantId ? account.tenantId : IsNull(),
        },
      });

      if (existing) {
        continue;
      }

      await repo.save(
        repo.create({
          tenantId: account.tenantId ?? null,
          name: `${account.name} (${currency})`.slice(0, 255),
          kind: 'processor',
          accountNumber: account.accountNumber ?? null,
          currency,
          ledgerAccountNumber: account.ledgerAccountNumber,
          processor,
          isActive: true,
        }),
      );
      this.logger.log(`Created ${processor} financial account for settlement currency ${currency}`);
    }
  }

  private async reconcile(
    account: AccountingFinancialAccountEntity,
    txId: string,
    item: ProcessorBalanceTransaction,
    part: 'gross' | 'fee',
  ): Promise<boolean> {
    // The same date the reconciliation books on (value date = available on, else the booking date): the account
    // roles must come from that fiscal year's chart.
    const date = toBookingDate(item.availableOn ?? item.created);

    try {
      const chartId = (await this.fiscalYears.resolvePostingTarget(date, this.dataSource.manager)).fiscalYear.chartId;

      if (part === 'fee' || item.type === 'stripe_fee' || item.type === 'application_fee') {
        const fees = await this.charts.requireAccountByRole(chartId, R.PAYMENT_FEES);

        await this.reconciliation.apply(
          txId,
          [
            {
              type: 'account',
              accountNumber: fees.number,
              amount: part === 'fee' ? -item.fee : item.amount,
              description: 'Processor fee',
            },
          ],
          null,
        );

        return true;
      }

      if (item.type === 'payout') {
        const transit = await this.charts.requireAccountByRole(chartId, R.CASH_IN_TRANSIT);

        await this.reconciliation.apply(
          txId,
          [{ type: 'account', accountNumber: transit.number, amount: item.amount, description: 'Processor payout' }],
          null,
        );

        return true;
      }

      if (['charge', 'payment', 'refund', 'payment_refund'].includes(item.type)) {
        // Already settled through the webhook / auto charge → only mark reconciled (no second booking).
        // A refund carries the original payment intent, so the settlement type must follow the movement's direction.
        const types =
          item.amount < 0 ? [SettlementType.REFUND, SettlementType.PAYMENT_REVERSAL] : [SettlementType.PAYMENT];
        const refs = (
          item.amount < 0 ? [item.sourceId, item.paymentIntentId] : [item.paymentIntentId, item.sourceId]
        ).filter((r): r is string => Boolean(r));
        const existing = refs.length
          ? await this.dataSource.getRepository(DocumentSettlementEntity).findOne({
              where: refs.map((externalId) => ({
                documentType: SettlementDocumentType.INVOICE,
                externalId,
                type: In(types),
              })),
            })
          : null;

        if (existing) {
          await this.dataSource
            .getRepository(AccountingBankTransactionEntity)
            .update(txId, { matchStatus: 'matched', matchedAt: new Date() });

          return true;
        }

        if (item.invoiceId && item.amount > 0) {
          await this.reconciliation.apply(txId, [{ type: 'invoice', id: item.invoiceId, amount: item.amount }], null, {
            matchMode: 'auto',
            webhookSource: 'processor_sync',
            // Same reference the payment webhook settles with: a late webhook for this payment is then a duplicate.
            externalId: item.paymentIntentId ?? item.sourceId ?? null,
          });

          return true;
        }
      }
    } catch (error) {
      this.logger.warn(`Could not reconcile processor movement ${item.id}: ${(error as Error).message}`);
    }

    await this.reconciliation.suggestAndAutoMatch([txId]);

    return false;
  }
}
