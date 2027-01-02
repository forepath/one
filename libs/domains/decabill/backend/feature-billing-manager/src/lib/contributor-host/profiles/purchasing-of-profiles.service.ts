import {
  type ProfileContribution,
  SUPPLIER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type SupplierOverviewCounts,
  SUPPLIERS,
  type SuppliersApi,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { SupplierContractsRepository } from '../../repositories/supplier-contracts.repository';
import { SupplierInvoicesRepository } from '../../repositories/supplier-invoices.repository';

import { OPEN_INVOICE_STATUSES, plural, queryOf, toAmounts, toDate, toNumber } from './profile-counts.utils';

const source = TrustFactorSource.SUPPLIER;
const NOT_BOOKED = ['draft', 'void'];
const SUPPLIER_IN_TENANT = 'EXISTS (SELECT 1 FROM billing_supplier_profiles sp WHERE sp.id = $1 AND sp.tenant_id = $2)';

/** Invoices and contracts of a supplier. */
@Injectable()
export class PurchasingOfProfilesService implements ProfileContribution {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly contracts: SupplierContractsRepository,
    private readonly invoices: SupplierInvoicesRepository,
    @Inject(SUPPLIERS) private readonly suppliers: SuppliersApi,
  ) {}

  async countForSupplier(supplierId: string): Promise<Partial<SupplierOverviewCounts<Date>>> {
    const [[invoices], balance, spend, [contracts]] = await Promise.all([
      queryOf(
        this.dataSource,
        supplierId,
        `SELECT COUNT(*) FILTER (WHERE status::text <> ALL($3::text[])) AS booked,
                COUNT(*) FILTER (WHERE status::text = ANY($4::text[])) AS open,
                COUNT(*) FILTER (WHERE status = 'draft') AS drafts,
                MAX(COALESCE(issue_date::timestamp, issued_at, created_at))
                  FILTER (WHERE status::text <> ALL($3::text[])) AS last_at
           FROM billing_supplier_invoices WHERE supplier_id = $1 AND ${SUPPLIER_IN_TENANT}`,
        NOT_BOOKED,
        OPEN_INVOICE_STATUSES,
      ),
      queryOf(
        this.dataSource,
        supplierId,
        `SELECT currency, SUM(balance_due) AS amount FROM billing_supplier_invoices
          WHERE supplier_id = $1 AND ${SUPPLIER_IN_TENANT} AND status::text = ANY($3::text[]) GROUP BY currency`,
        OPEN_INVOICE_STATUSES,
      ),
      queryOf(
        this.dataSource,
        supplierId,
        `SELECT currency, SUM(total_gross) AS amount FROM billing_supplier_invoices
          WHERE supplier_id = $1 AND ${SUPPLIER_IN_TENANT} AND status::text <> ALL($3::text[])
            AND COALESCE(issue_date::timestamp, issued_at, created_at) >= now() - interval '12 months'
          GROUP BY currency`,
        NOT_BOOKED,
      ),
      queryOf(
        this.dataSource,
        supplierId,
        `SELECT COUNT(*) AS total FROM billing_supplier_contracts WHERE supplier_id = $1 AND ${SUPPLIER_IN_TENANT}`,
      ),
    ]);

    return {
      bookedInvoices: toNumber(invoices?.['booked']),
      openInvoices: toNumber(invoices?.['open']),
      draftInvoices: toNumber(invoices?.['drafts']),
      openBalance: toAmounts(balance),
      spendLast12Months: toAmounts(spend),
      lastInvoiceAt: toDate(invoices?.['last_at']),
      contracts: toNumber(contracts?.['total']),
    };
  }

  async findDeletionBlocker({ kind, profileId }: TrustScoreSubject): Promise<string | null> {
    if (kind !== 'supplier') return null;

    return (await this.invoices.countBySupplierId(profileId)) > 0 ? 'Cannot delete supplier with invoices' : null;
  }

  async listTrustFactors({ kind, profileId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'supplier') return [];

    const { vatId, country } = await this.suppliers.getById(profileId);
    const [contractCount, stats] = await Promise.all([
      this.contracts.countBySupplierId(profileId),
      this.invoices.trustStatsBySupplierId(profileId, { vatId, country }),
    ]);

    return [
      ...(contractCount > 0
        ? [
            {
              ...CONFIG.contractOnFile,
              label: 'Contract on file',
              description: `${plural(contractCount, 'supplier contract')} recorded.`,
              source,
              metadata: { count: contractCount },
            },
          ]
        : []),
      ...(stats.bookedMonths >= CONFIG.tenure.minMonths
        ? [
            {
              id: CONFIG.tenure.id,
              label: 'Established supplier',
              description: `Supplier invoices were booked in ${plural(stats.bookedMonths, 'month')}.`,
              points: CONFIG.tenure.points,
              source,
              metadata: { months: stats.bookedMonths },
            },
          ]
        : []),
      ...this.perInvoice(
        CONFIG.documentedInvoices,
        stats.documented,
        'Documented invoices',
        `${plural(stats.documented, 'booked invoice')} with the supplier's original document attached.`,
      ),
      ...this.perInvoice(
        CONFIG.identityMismatch,
        stats.identityMismatches,
        'Identity mismatch on invoices',
        `${plural(stats.identityMismatches, 'booked invoice')} carry a VAT ID or country that differs from the supplier profile.`,
      ),
      ...this.perInvoice(
        CONFIG.voidedInvoices,
        stats.voided,
        'Voided invoices',
        `${plural(stats.voided, 'supplier invoice')} had to be voided.`,
      ),
      ...this.perInvoice(
        CONFIG.undocumentedInvoices,
        stats.undocumented,
        'Invoices without document',
        `${plural(stats.undocumented, 'booked invoice')} have no original document attached.`,
      ),
    ];
  }

  private perInvoice(
    { id, points, cap }: { id: string; points: number; cap: number },
    count: number,
    label: string,
    description: string,
  ): TrustScoreFactor[] {
    const appliedCount = Math.min(count, cap);

    return appliedCount > 0
      ? [{ id, label, description, points: appliedCount * points, source, metadata: { count, appliedCount } }]
      : [];
  }
}
