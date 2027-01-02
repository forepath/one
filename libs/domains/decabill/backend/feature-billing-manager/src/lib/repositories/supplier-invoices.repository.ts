import { type FxUnconverted, fxConvertSql, FX_TARGET_PARAM, toUnconverted } from '@decabill/tax-currency-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';

import { BILLED_INVOICE_STATUSES, InvoiceStatus } from '../constants/invoice-status.constants';
import { SupplierInvoiceEntity } from '../entities/supplier-invoice.entity';

/** Document date of a supplier invoice for currency conversion (raw SQL alias `inv`). */
const SUPPLIER_DOCUMENT_DATE = 'COALESCE(inv.issue_date, CAST(inv.issued_at AS date), CAST(inv.created_at AS date))';
/** Gross converted at the document date into the target currency `$2` (raw SQL alias `inv`). */
const SUPPLIER_GROSS_CONVERTED = fxConvertSql('inv.total_gross', 'inv.currency', SUPPLIER_DOCUMENT_DATE, '$2');
/** Open balance converted at today's rate into the target currency `$2` (raw SQL alias `inv`). */
const SUPPLIER_OPEN_CONVERTED = fxConvertSql('inv.balance_due', 'inv.currency', 'CURRENT_DATE', '$2');
/** Gross converted at the issue date (query builder alias `invoice`, target `:fxTarget`). */
const SUPPLIER_SERIES_CONVERTED = fxConvertSql('invoice.total_gross', 'invoice.currency', 'invoice.issue_date');

@Injectable()
export class SupplierInvoicesRepository {
  constructor(
    @InjectRepository(SupplierInvoiceEntity)
    private readonly repository: Repository<SupplierInvoiceEntity>,
  ) {}

  private baseQb() {
    return this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplier', 'supplier.id = invoice.supplier_id')
      .andWhere('supplier.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });
  }

  async findByIdOrThrow(id: string): Promise<SupplierInvoiceEntity> {
    const entity = await this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .leftJoinAndSelect('invoice.lineItems', 'lineItems')
      .leftJoinAndSelect('invoice.contract', 'contract')
      .leftJoinAndMapOne(
        'invoice.supplier',
        'billing_supplier_profiles',
        'supplier',
        'supplier.id = invoice.supplier_id',
      )
      .where('invoice.id = :id', { id })
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('lineItems.position', 'ASC')
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Supplier invoice with ID ${id} not found`);
    }

    return entity;
  }

  async findAll(params: {
    limit: number;
    offset: number;
    search?: string;
    status?: InvoiceStatus;
    supplierId?: string;
  }): Promise<{ items: SupplierInvoiceEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .leftJoinAndMapOne(
        'invoice.supplier',
        'billing_supplier_profiles',
        'supplier',
        'supplier.id = invoice.supplier_id',
      )
      .leftJoinAndSelect('invoice.contract', 'contract')
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (params.status) {
      qb.andWhere('invoice.status = :status', { status: params.status });
    }

    if (params.supplierId) {
      qb.andWhere('invoice.supplier_id = :supplierId', { supplierId: params.supplierId });
    }

    if (params.search?.trim()) {
      const term = `%${params.search.trim().toLowerCase()}%`;

      qb.andWhere(
        `(LOWER(COALESCE(invoice.invoice_number, '')) LIKE :term
          OR LOWER(invoice.id::text) LIKE :term
          OR LOWER(COALESCE(supplier.company, '')) LIKE :term
          OR LOWER(COALESCE(supplier.email, '')) LIKE :term
          OR LOWER(supplier.supplier_number) LIKE :term
          OR LOWER(COALESCE(contract.contract_number, '')) LIKE :term
          OR LOWER(COALESCE(invoice.our_order_reference, '')) LIKE :term
          OR LOWER(COALESCE(invoice.buyer_reference, '')) LIKE :term)`,
        { term },
      );
    }

    const total = await qb.getCount();
    const items = await qb.orderBy('invoice.createdAt', 'DESC').take(params.limit).skip(params.offset).getMany();

    return { items, total };
  }

  async countBySupplierId(supplierId: string): Promise<number> {
    return await this.repository.count({ where: { supplierId } });
  }

  /**
   * Trust-score aggregates of one supplier (current tenant). Booked = neither draft nor void. A mismatch is a booked
   * invoice whose captured supplier VAT ID / country differs from the profile's current values (only compared where
   * both sides are set).
   */
  async trustStatsBySupplierId(
    supplierId: string,
    profile: { vatId?: string | null; country?: string | null },
  ): Promise<{
    bookedMonths: number;
    documented: number;
    undocumented: number;
    voided: number;
    identityMismatches: number;
  }> {
    const rows: Array<Record<string, string | number | null>> = await this.repository.query(
      `SELECT
         COUNT(DISTINCT date_trunc('month', COALESCE(si.issue_date::timestamp, si.issued_at, si.created_at)))
           FILTER (WHERE si.status NOT IN ('draft', 'void')) AS booked_months,
         COUNT(*) FILTER (WHERE si.status NOT IN ('draft', 'void') AND si.has_uploaded_document = true) AS documented,
         COUNT(*) FILTER (WHERE si.status NOT IN ('draft', 'void') AND si.has_uploaded_document = false) AS undocumented,
         COUNT(*) FILTER (WHERE si.status = 'void') AS voided,
         COUNT(*) FILTER (
           WHERE si.status NOT IN ('draft', 'void')
             AND (
               ($2::text IS NOT NULL AND si.supplier_vat_id IS NOT NULL
                 AND UPPER(REPLACE(si.supplier_vat_id, ' ', '')) <> UPPER(REPLACE($2::text, ' ', '')))
               OR ($3::text IS NOT NULL AND si.supplier_country IS NOT NULL AND UPPER(si.supplier_country) <> UPPER($3::text))
             )
         ) AS identity_mismatches
       FROM billing_supplier_invoices si
       INNER JOIN billing_supplier_profiles sp ON sp.id = si.supplier_id
       WHERE si.supplier_id = $1 AND sp.tenant_id = $4`,
      [supplierId, profile.vatId?.trim() || null, profile.country?.trim() || null, getRequiredTenantId()],
    );
    const row = rows?.[0] ?? {};

    return {
      bookedMonths: Number(row['booked_months'] ?? 0),
      documented: Number(row['documented'] ?? 0),
      undocumented: Number(row['undocumented'] ?? 0),
      voided: Number(row['voided'] ?? 0),
      identityMismatches: Number(row['identity_mismatches'] ?? 0),
    };
  }

  /** Invoice of the supplier with that number (numbers are the supplier's own, unique per supplier). */
  async findIdByInvoiceNumber(invoiceNumber: string, supplierId: string, excludeId?: string): Promise<string | null> {
    const qb = this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .select('invoice.id', 'id')
      .where('invoice.invoice_number = :invoiceNumber', { invoiceNumber })
      .andWhere('invoice.supplier_id = :supplierId', { supplierId })
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (excludeId) {
      qb.andWhere('invoice.id != :excludeId', { excludeId });
    }

    const row = await qb.getRawOne<{ id: string }>();

    return row?.id ?? null;
  }

  async create(dto: Partial<SupplierInvoiceEntity>): Promise<SupplierInvoiceEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<SupplierInvoiceEntity>): Promise<SupplierInvoiceEntity> {
    await this.findByIdOrThrow(id);
    await this.repository.update(id, dto as never);

    return await this.findByIdOrThrow(id);
  }

  /** Issued / partially paid supplier invoices of the current tenant due before `now` become overdue. */
  async markOverdueBefore(now: Date): Promise<number> {
    const today = now.toISOString().slice(0, 10);
    const rows: unknown[] = await this.repository.manager.query(
      `
        UPDATE billing_supplier_invoices si
        SET status = 'overdue'
        FROM billing_supplier_profiles sp
        WHERE sp.id = si.supplier_id
          AND sp.tenant_id = $1
          AND si.status IN ('issued', 'partially_paid')
          AND si.due_date IS NOT NULL
          AND si.due_date < $2::date
        RETURNING si.id
      `,
      [getRequiredTenantId(), today],
    );

    return Array.isArray(rows) ? (Array.isArray(rows[0]) ? (rows[0] as unknown[]).length : rows.length) : 0;
  }

  async delete(id: string): Promise<void> {
    await this.findByIdOrThrow(id);
    await this.repository.delete(id);
  }

  async findIssuedInPeriod(from: Date, to: Date): Promise<SupplierInvoiceEntity[]> {
    return await this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .leftJoinAndSelect('invoice.lineItems', 'lineItems')
      .leftJoinAndMapOne(
        'invoice.supplier',
        'billing_supplier_profiles',
        'supplier',
        'supplier.id = invoice.supplier_id',
      )
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('invoice.status IN (:...statuses)', {
        // Voided invoices keep their original booking; the cancellation is exported in the void period.
        statuses: [
          InvoiceStatus.ISSUED,
          InvoiceStatus.PAID,
          InvoiceStatus.PARTIALLY_PAID,
          InvoiceStatus.OVERDUE,
          InvoiceStatus.VOID,
        ],
      })
      .andWhere('invoice.issue_date IS NOT NULL')
      .andWhere('invoice.issue_date >= :from', { from: from.toISOString().slice(0, 10) })
      .andWhere('invoice.issue_date <= :to', { to: to.toISOString().slice(0, 10) })
      .orderBy('lineItems.position', 'ASC')
      .getMany();
  }

  async findVoidedInPeriod(from: Date, to: Date): Promise<SupplierInvoiceEntity[]> {
    return await this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .leftJoinAndSelect('invoice.lineItems', 'lineItems')
      .leftJoinAndMapOne(
        'invoice.supplier',
        'billing_supplier_profiles',
        'supplier',
        'supplier.id = invoice.supplier_id',
      )
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('invoice.status = :status', { status: InvoiceStatus.VOID })
      .andWhere('invoice.voided_at IS NOT NULL')
      .andWhere('invoice.voided_at >= :from', { from })
      .andWhere('invoice.voided_at <= :to', { to })
      .orderBy('lineItems.position', 'ASC')
      .getMany();
  }

  /**
   * Count and gross of all non-draft supplier invoices; the gross in `currency`, converted at each document date
   * (issue date, else issued/created date). Gross without a rate is left out and listed per original currency.
   */
  async sumExpenseTotals(
    currency: string,
  ): Promise<{ totalGross: number; count: number; unconverted: FxUnconverted[] }> {
    const tenantId = getRequiredTenantId();
    const target = currency.trim().toUpperCase();
    const where = `FROM billing_supplier_invoices inv
        INNER JOIN billing_supplier_profiles sp ON sp.id = inv.supplier_id
        WHERE sp.tenant_id = $1
          AND inv.status <> 'draft'`;
    const rows = await this.repository.query(
      `
        SELECT
          COUNT(*)::int AS count,
          COALESCE(SUM(${SUPPLIER_GROSS_CONVERTED}), 0) AS total_gross
        ${where}
      `,
      [tenantId, target],
    );
    const unconverted = await this.repository.query(
      `
        SELECT UPPER(inv.currency) AS currency, COALESCE(SUM(inv.total_gross), 0) AS amount
        ${where}
          AND ${SUPPLIER_GROSS_CONVERTED} IS NULL
        GROUP BY UPPER(inv.currency)
      `,
      [tenantId, target],
    );

    return {
      count: Number(rows?.[0]?.count ?? 0),
      totalGross: Number(rows?.[0]?.total_gross ?? 0),
      unconverted: toUnconverted(unconverted),
    };
  }

  /**
   * Expense gross (billed supplier invoices) per period in `currency`, converted at each issue date. Periods whose
   * invoices all lack a rate are omitted; see {@link findUnconvertedExpenseInPeriod}.
   */
  async sumExpenseGrossByPeriod(
    from: Date,
    to: Date,
    groupBy: 'day' | 'month',
    currency: string,
    supplierId?: string,
  ): Promise<{ period: string; totalGross: number }[]> {
    const qb = this.expenseInPeriodQuery(from, to, currency, supplierId);
    // Format calendar issue_date in SQL so period keys never shift via JS/Date timezone conversion.
    const periodExpr =
      groupBy === 'month'
        ? `to_char(date_trunc('month', invoice.issue_date), 'YYYY-MM-01')`
        : `to_char(invoice.issue_date, 'YYYY-MM-DD')`;
    const rows = await qb
      .select(periodExpr, 'period')
      .addSelect(`SUM(${SUPPLIER_SERIES_CONVERTED})`, 'totalGross')
      .groupBy(periodExpr)
      .orderBy(periodExpr, 'ASC')
      .getRawMany<{ period: string | Date; totalGross: string | null }>();

    return rows
      .filter((row) => row.totalGross != null)
      .map((row) => ({
        period: this.normalizeExpensePeriodKey(row.period),
        totalGross: parseFloat(String(row.totalGross)),
      }));
  }

  /** Expense gross in the period left out of {@link sumExpenseGrossByPeriod} (no rate), per original currency. */
  async findUnconvertedExpenseInPeriod(
    from: Date,
    to: Date,
    currency: string,
    supplierId?: string,
  ): Promise<FxUnconverted[]> {
    const rows = await this.expenseInPeriodQuery(from, to, currency, supplierId)
      .select('UPPER(invoice.currency)', 'currency')
      .addSelect('COALESCE(SUM(invoice.total_gross), 0)', 'amount')
      .andWhere(`${SUPPLIER_SERIES_CONVERTED} IS NULL`)
      .groupBy('UPPER(invoice.currency)')
      .getRawMany<{ currency: string; amount: string }>();

    return toUnconverted(rows);
  }

  private expenseInPeriodQuery(
    from: Date,
    to: Date,
    currency: string,
    supplierId?: string,
  ): SelectQueryBuilder<SupplierInvoiceEntity> {
    const qb = this.repository
      .createQueryBuilder('invoice')
      .innerJoin('billing_supplier_profiles', 'supplierFilter', 'supplierFilter.id = invoice.supplier_id')
      .andWhere('supplierFilter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('invoice.status IN (:...statuses)', { statuses: BILLED_INVOICE_STATUSES })
      .andWhere('invoice.issue_date IS NOT NULL')
      .andWhere('invoice.issue_date >= :from', { from: from.toISOString().slice(0, 10) })
      .andWhere('invoice.issue_date <= :to', { to: to.toISOString().slice(0, 10) })
      .setParameter(FX_TARGET_PARAM, currency.trim().toUpperCase());

    if (supplierId) {
      qb.andWhere('invoice.supplier_id = :supplierId', { supplierId });
    }

    return qb;
  }

  private normalizeExpensePeriodKey(period: string | Date): string {
    if (period instanceof Date) {
      return period.toISOString().slice(0, 10);
    }

    const raw = String(period).trim();
    const dateOnly = raw.match(/^(\d{4}-\d{2}-\d{2})/);

    return dateOnly?.[1] ?? raw.slice(0, 10);
  }

  /**
   * Counts plus open and paid gross in `currency`: open balances at today's rate, paid gross at the document date.
   * Amounts without a rate are left out: `openUnconverted` (open balances) and `paidUnconverted` (paid gross), per
   * original currency.
   */
  async summaryStats(currency: string): Promise<{
    openCount: number;
    openGross: number;
    paidCount: number;
    paidGross: number;
    draftCount: number;
    openUnconverted: FxUnconverted[];
    paidUnconverted: FxUnconverted[];
  }> {
    const tenantId = getRequiredTenantId();
    const target = currency.trim().toUpperCase();
    const from = `FROM billing_supplier_invoices inv
        INNER JOIN billing_supplier_profiles sp ON sp.id = inv.supplier_id
        WHERE sp.tenant_id = $1`;
    const rows = await this.repository.query(
      `
        SELECT
          COUNT(*) FILTER (WHERE inv.status IN ('issued', 'partially_paid', 'overdue'))::int AS open_count,
          COALESCE(SUM(${SUPPLIER_OPEN_CONVERTED}) FILTER (WHERE inv.status IN ('issued', 'partially_paid', 'overdue')), 0) AS open_gross,
          COUNT(*) FILTER (WHERE inv.status = 'paid')::int AS paid_count,
          COALESCE(SUM(${SUPPLIER_GROSS_CONVERTED}) FILTER (WHERE inv.status = 'paid'), 0) AS paid_gross,
          COUNT(*) FILTER (WHERE inv.status = 'draft')::int AS draft_count
        ${from}
      `,
      [tenantId, target],
    );
    const missing: Array<{ kind: 'open' | 'paid'; currency: string; amount: string }> = await this.repository.query(
      `
        SELECT 'open' AS kind, UPPER(inv.currency) AS currency, COALESCE(SUM(inv.balance_due), 0) AS amount
        ${from}
          AND inv.status IN ('issued', 'partially_paid', 'overdue')
          AND ${SUPPLIER_OPEN_CONVERTED} IS NULL
        GROUP BY UPPER(inv.currency)
        UNION ALL
        SELECT 'paid' AS kind, UPPER(inv.currency) AS currency, COALESCE(SUM(inv.total_gross), 0) AS amount
        ${from}
          AND inv.status = 'paid'
          AND ${SUPPLIER_GROSS_CONVERTED} IS NULL
        GROUP BY UPPER(inv.currency)
      `,
      [tenantId, target],
    );
    const row = rows?.[0] ?? {};

    return {
      openCount: Number(row.open_count ?? 0),
      openGross: Number(row.open_gross ?? 0),
      paidCount: Number(row.paid_count ?? 0),
      paidGross: Number(row.paid_gross ?? 0),
      draftCount: Number(row.draft_count ?? 0),
      openUnconverted: toUnconverted((missing ?? []).filter((item) => item.kind === 'open')),
      paidUnconverted: toUnconverted((missing ?? []).filter((item) => item.kind === 'paid')),
    };
  }
}
