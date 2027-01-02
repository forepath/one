import {
  CUSTOMER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type CustomerCurrencyBlocker,
  type CustomerOverviewCounts,
  type CustomerReferenceValue,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { AutoPaymentStatus } from '../../constants/auto-payment-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { InvoicesRepository } from '../../repositories/invoices.repository';

import {
  ACCOUNT_IN_TENANT,
  countOf,
  listUsedReferencesOf,
  OPEN_INVOICE_STATUSES,
  queryOf,
  toAmounts,
  toDate,
  toNumber,
} from './profile-counts.utils';

const source = TrustFactorSource.CUSTOMER;

/** What invoices and open positions say about a customer. */
@Injectable()
export class InvoicesOfProfilesService implements ProfileContribution<EntityManager> {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly invoices: InvoicesRepository,
  ) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [[row], balance] = await Promise.all([
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) FILTER (WHERE status::text = ANY($3::text[])) AS open,
                COUNT(*) FILTER (WHERE status = 'overdue'
                  OR (status::text = ANY($3::text[]) AND due_date IS NOT NULL AND due_date < CURRENT_DATE)) AS overdue,
                COUNT(*) FILTER (WHERE status <> 'draft') AS total,
                MAX(COALESCE(issued_at, created_at)) FILTER (WHERE status <> 'draft') AS last_at
           FROM billing_invoices WHERE user_id = $1 AND ${ACCOUNT_IN_TENANT}`,
        OPEN_INVOICE_STATUSES,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT currency, SUM(balance_due) AS amount
           FROM billing_invoices WHERE user_id = $1 AND ${ACCOUNT_IN_TENANT} AND status::text = ANY($3::text[])
          GROUP BY currency`,
        OPEN_INVOICE_STATUSES,
      ),
    ]);

    return {
      openInvoices: toNumber(row?.['open']),
      overdueInvoices: toNumber(row?.['overdue']),
      totalInvoices: toNumber(row?.['total']),
      openBalance: toAmounts(balance),
      lastInvoiceAt: toDate(row?.['last_at']),
    };
  }

  async listCurrencyBlockers(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    const runner = manager ?? this.dataSource;
    const positions = await countOf(
      runner,
      'SELECT COUNT(*) AS count FROM billing_open_positions WHERE user_id = $1 AND invoice_ref_id IS NULL',
      userId,
    );
    const invoices = await countOf(
      runner,
      `SELECT COUNT(*) AS count FROM billing_invoices
        WHERE user_id = $1 AND status NOT IN ('draft', 'void') AND balance_due <> 0`,
      userId,
    );

    return [
      { reason: 'open_positions', count: positions },
      { reason: 'invoices', count: invoices },
    ];
  }

  async findDeletionBlocker({ kind, userId }: TrustScoreSubject): Promise<string | null> {
    if (kind !== 'customer' || !userId) return null;

    return (await this.invoices.countByUserId(userId)) > 0 ? 'Cannot delete profile for user with invoices' : null;
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    return await listUsedReferencesOf(
      this.dataSource,
      { table: 'billing_invoices', condition: `status <> 'draft'` },
      userId,
      references,
    );
  }

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'customer' || !userId) return [];

    const [openOverdue, billedSubscriptionInvoiceCount, autoPaymentExhausted, collected] = await Promise.all([
      this.invoices.findOpenOverdueByUserId(userId),
      this.invoices.countBilledSubscriptionInvoicesByUserId(userId),
      this.invoices.hasAutoPaymentExhaustedByUserId(userId),
      this.invoices.countWithCollectionByUserId(userId),
    ]);
    const factors: TrustScoreFactor[] = [];

    if (billedSubscriptionInvoiceCount >= 2) {
      factors.push({
        ...CONFIG.multiPeriodTenure,
        label: 'Multi-period tenure',
        description: 'The customer has already been billed across at least two subscription billing periods.',
        source,
        metadata: { billedSubscriptionInvoiceCount },
      });
    }

    factors.push(...this.overdueFactors(openOverdue));

    const collectedApplied = Math.min(collected, CONFIG.collectionCases.cap);

    if (collectedApplied > 0) {
      factors.push({
        id: CONFIG.collectionCases.id,
        label: 'Handed over to collection',
        description: `${collected} invoice${collected === 1 ? ' was' : 's were'} handed over to a collection agency.`,
        points: collectedApplied * CONFIG.collectionCases.points,
        source,
        metadata: { count: collected, appliedCount: collectedApplied },
      });
    }

    if (autoPaymentExhausted) {
      factors.push({
        ...CONFIG.autoPaymentExhausted,
        label: 'Auto-payment exhausted',
        description: `At least one invoice reached the auto-payment status "${AutoPaymentStatus.EXHAUSTED}".`,
        source,
      });
    }

    return factors;
  }

  /** Unpaid invoices, and how far their reminders have come. */
  private overdueFactors(
    invoices: readonly Pick<InvoiceEntity, 'dunningStatus' | 'dunningLevel'>[],
  ): TrustScoreFactor[] {
    const count = invoices.length;
    const appliedCount = Math.min(count, CONFIG.overdueInvoices.cap);
    const level = invoices
      .filter(({ dunningStatus }) => dunningStatus === 'active' || dunningStatus === 'paused')
      .reduce((max, { dunningLevel }) => Math.max(max, Number(dunningLevel ?? 0)), 0);
    const appliedLevel = Math.min(level, CONFIG.dunningLevel.cap);

    return [
      ...(appliedCount > 0
        ? [
            {
              id: CONFIG.overdueInvoices.id,
              label: 'Open or overdue invoices',
              description: `The customer currently has ${count} open or overdue invoice${count === 1 ? '' : 's'}.`,
              points: appliedCount * CONFIG.overdueInvoices.points,
              source,
              metadata: { count, appliedCount },
            },
          ]
        : []),
      ...(appliedLevel > 0
        ? [
            {
              id: CONFIG.dunningLevel.id,
              label: 'Dunning in progress',
              description: `An open invoice of the customer has reached dunning level ${level}.`,
              points: appliedLevel * CONFIG.dunningLevel.points,
              source,
              metadata: { level, appliedLevel },
            },
          ]
        : []),
    ];
  }
}
