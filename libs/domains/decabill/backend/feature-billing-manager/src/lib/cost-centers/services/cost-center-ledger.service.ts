import { randomUUID } from 'node:crypto';

import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { runWithTenantId } from '@forepath/shared/backend';
import { fromCents, toCents } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { AccountingConfigService } from '../../accounting/services/accounting-config.service';
import {
  COST_CENTER_AUTOMATIC_SOURCE_TYPES,
  COST_CENTER_JOURNAL_SOURCE_TYPES,
  CostCenterDirection,
  CostCenterOrigin,
  CostCenterSourceType,
} from '../constants/cost-center.constants';

import { CostCenterResolverService, type ResolvedCostCenter } from './cost-center-resolver.service';

export interface CostCenterBookingRow {
  tenantId: string;
  costCenterId: string | null;
  bookingDate: string;
  direction: CostCenterDirection;
  /** Signed amount; in the functional currency once stored (`insertRows` converts foreign-currency rows). */
  amount: number;
  /** Document currency (converted to the functional currency on insert). */
  currency: string;
  /** Set on converted rows: the document amount, currency and rate (units per 1 functional currency). */
  originalAmount?: number | null;
  originalCurrency?: string | null;
  fxRate?: number | null;
  fxRateDate?: string | null;
  sourceType: CostCenterSourceType;
  sourceId: string;
  sourceLineId?: string | null;
  sourceEvent: string;
  origin: CostCenterOrigin;
  documentNumber?: string | null;
  description: string;
  counterpartyType?: string | null;
  counterpartyId?: string | null;
  groupId?: string | null;
  allocationRunId?: string | null;
  reversalOfGroupId?: string | null;
  reversed?: boolean;
  createdByUserId?: string | null;
}

export interface CostCenterCatchUpResult {
  invoicesIssued: number;
  invoicesVoided: number;
  creditDocuments: number;
  supplierInvoicesIssued: number;
  supplierInvoicesVoided: number;
  inventoryMovements: number;
  collectionCommissions: number;
  /** Fleet fuel / charging entries booked / reversed. */
  vehicleFuelEntries?: number;
  vehicleFuelEntriesVoided?: number;
  shipmentCarrierCosts?: number;
  journalEntries: number;
  /** Documents rebooked because their bookings were not converted to the functional currency yet. */
  reconverted?: number;
}

interface SourceEvent {
  tenantId: string;
  bookingDate: string;
  rows: CostCenterBookingRow[];
}

const BATCH = 200;
/** Upper bound of batches per source and run (the next run continues). */
const MAX_BATCHES = 25;

/**
 * Cost center ledger: books issued documents (invoices, credit notes, cancellations, supplier invoices, cost of goods,
 * collection commission, P&L lines of accounting entries without own document) onto cost centers. Every document
 * event is booked once (`billing_cost_center_source_states`); the catch-up job backfills history and anything the
 * last run missed. A rebuild re-resolves the automatic bookings of a period after defaults changed.
 */
@Injectable()
export class CostCenterLedgerService {
  private readonly logger = new Logger(CostCenterLedgerService.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly resolver: CostCenterResolverService,
    @Optional() private readonly accountingConfig?: AccountingConfigService,
    @Optional() @Inject(EXCHANGE_RATES) private readonly fx?: ExchangeRatesApi<EntityManager>,
  ) {}

  // ── Catch-up ─────────────────────────────────────────────────────────────

  /**
   * Books every document event not yet in the ledger (`tenantId` limits the run to one tenant). Returns null when a
   * run is already in progress on this instance.
   */
  async catchUp(tenantId?: string | null): Promise<CostCenterCatchUpResult | null> {
    if (this.running) {
      return null;
    }

    this.running = true;

    try {
      // A tenant's documents are converted into that tenant's functional currency (tenant-scoped setting), also when
      // a global admin syncs another tenant.
      return tenantId
        ? await runWithTenantId(tenantId, () => this.catchUpInContext(tenantId))
        : await this.catchUpInContext(null);
    } finally {
      this.running = false;
    }
  }

  private async catchUpInContext(tenantId: string | null): Promise<CostCenterCatchUpResult> {
    const t = tenantId ?? null;
    const accounting = this.accountingEnabled();
    const reconverted = await this.dropUnconverted(t);

    return {
      reconverted,
      invoicesIssued: await this.each(
        `SELECT i.id FROM billing_invoices i JOIN users u ON u.id = i.user_id
           WHERE i.status <> 'draft' AND i.issued_at IS NOT NULL ${t ? 'AND u.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'invoice' AND s.source_id = i.id::text AND s.source_event = 'issued')
           ORDER BY i.issued_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.INVOICE, 'issued'],
        (m, id) => this.bookInvoiceIssued(m, id),
      ),
      invoicesVoided: await this.each(
        `SELECT i.id FROM billing_invoices i JOIN users u ON u.id = i.user_id
           WHERE i.status = 'void' AND i.voided_at IS NOT NULL AND i.issued_at IS NOT NULL ${t ? 'AND u.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'invoice' AND s.source_id = i.id::text AND s.source_event = 'voided')
           ORDER BY i.voided_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.INVOICE, 'voided'],
        (m, id) => this.bookInvoiceVoided(m, id),
      ),
      creditDocuments: await this.each(
        `SELECT c.id FROM billing_invoice_credit_documents c
           JOIN billing_invoices i ON i.id = c.invoice_id JOIN users u ON u.id = i.user_id
           WHERE c.credit_net <> 0 ${t ? 'AND u.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'credit_document' AND s.source_id = c.id::text AND s.source_event = 'created')
           ORDER BY c.withdrawn_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.CREDIT_DOCUMENT, 'created'],
        (m, id) => this.bookCreditDocument(m, id),
      ),
      supplierInvoicesIssued: await this.each(
        `SELECT s.id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id
           WHERE s.status <> 'draft' AND s.issued_at IS NOT NULL ${t ? 'AND p.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states x
                             WHERE x.source_type = 'supplier_invoice' AND x.source_id = s.id::text AND x.source_event = 'issued')
           ORDER BY s.issued_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.SUPPLIER_INVOICE, 'issued'],
        (m, id) => this.bookSupplierInvoiceIssued(m, id, accounting),
      ),
      supplierInvoicesVoided: await this.each(
        `SELECT s.id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id
           WHERE s.status = 'void' AND s.voided_at IS NOT NULL AND s.issued_at IS NOT NULL ${t ? 'AND p.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states x
                             WHERE x.source_type = 'supplier_invoice' AND x.source_id = s.id::text AND x.source_event = 'voided')
           ORDER BY s.voided_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.SUPPLIER_INVOICE, 'voided'],
        (m, id) => this.bookSupplierInvoiceVoided(m, id, accounting),
      ),
      inventoryMovements: await this.each(
        `SELECT mv.id FROM billing_inventory_movements mv
           WHERE mv.total_cost IS NOT NULL AND mv.total_cost <> 0 ${t ? 'AND mv.tenant_id = $1' : ''}
             AND (mv.type = 'withdrawal' OR (mv.type = 'putaway' AND mv.reason IN ('return', 'correction', 'other')))
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'inventory_movement' AND s.source_id = mv.id::text AND s.source_event = 'booked')
           ORDER BY mv.created_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.INVENTORY_MOVEMENT, 'booked'],
        (m, id) => this.bookInventoryMovement(m, id),
      ),
      collectionCommissions: await this.each(
        `SELECT e.id FROM billing_collection_case_events e
           WHERE e.commission IS NOT NULL AND e.commission > 0 ${t ? 'AND e.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'collection_commission' AND s.source_id = e.id::text AND s.source_event = 'booked')
           ORDER BY e.occurred_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.COLLECTION_COMMISSION, 'booked'],
        (m, id) => this.bookCollectionCommission(m, id),
      ),
      vehicleFuelEntries: await this.each(
        `SELECT f.id FROM billing_vehicle_fuel_entries f
           WHERE f.payment_method <> 'supplier_invoice' AND f.supplier_invoice_id IS NULL AND f.amount_net <> 0
             ${t ? 'AND f.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'vehicle_fuel' AND s.source_id = f.id::text AND s.source_event = 'booked')
           ORDER BY f.fueled_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.VEHICLE_FUEL, 'booked'],
        (m, id) => this.bookVehicleFuel(m, id),
      ),
      vehicleFuelEntriesVoided: await this.each(
        `SELECT f.id FROM billing_vehicle_fuel_entries f
           WHERE f.voided_at IS NOT NULL ${t ? 'AND f.tenant_id = $1' : ''}
             AND EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                         WHERE s.source_type = 'vehicle_fuel' AND s.source_id = f.id::text AND s.source_event = 'booked')
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                             WHERE s.source_type = 'vehicle_fuel' AND s.source_id = f.id::text AND s.source_event = 'voided')
           ORDER BY f.voided_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.VEHICLE_FUEL, 'voided'],
        (m, id) => this.bookVehicleFuelVoided(m, id),
      ),
      shipmentCarrierCosts: await this.each(
        `SELECT s.id || ':' || s.carrier_cost_revision AS id FROM billing_shipments s
           WHERE s.carrier_cost_revision > 0 ${t ? 'AND s.tenant_id = $1' : ''}
             AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states st
                             WHERE st.source_type = 'shipment_carrier_cost'
                               AND st.source_id = s.id || ':' || s.carrier_cost_revision AND st.source_event = 'booked')
           ORDER BY s.updated_at LIMIT ${BATCH}`,
        t,
        [CostCenterSourceType.SHIPMENT_CARRIER_COST, 'booked'],
        (m, id) => this.bookShipmentCarrierCost(m, id),
      ),
      journalEntries: accounting
        ? await this.each(
            `SELECT e.id FROM billing_accounting_journal_entries e
               WHERE e.tenant_id IS NOT NULL AND e.source_type = ANY($${t ? 2 : 1}) ${t ? 'AND e.tenant_id = $1' : ''}
                 AND NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states s
                                 WHERE s.source_type = 'journal' AND s.source_id = e.id::text AND s.source_event = 'posted')
               ORDER BY e.posting_date, e.entry_number LIMIT ${BATCH}`,
            t,
            [CostCenterSourceType.JOURNAL, 'posted'],
            (m, id) => this.bookJournalEntry(m, id),
            [[...COST_CENTER_JOURNAL_SOURCE_TYPES]],
          )
        : 0,
    };
  }

  /**
   * Re-resolves the automatic bookings of a tenant within [from, to] (by booking date) with today's defaults chain:
   * removes them with their idempotency markers and books the documents again. Manual reallocations and allocation runs
   * are kept (allocation runs of the period may need to be reversed and run again).
   */
  async rebuild(
    tenantId: string,
    from: string,
    to: string,
  ): Promise<{ removed: number; result: CostCenterCatchUpResult | null }> {
    const removed = await this.dataSource.transaction(async (manager) => {
      const types = [...COST_CENTER_AUTOMATIC_SOURCE_TYPES];
      const range = [tenantId, from, to];
      // Events derived from a document booked in the range (cancellations, credit notes, commission split along the
      // invoice) are re-resolved with it, even when dated later; otherwise they would keep the old cost centers.
      const dependents = `
        (source_type = 'invoice' AND source_id IN (SELECT source_id FROM billing_cost_center_source_states
           WHERE tenant_id = $1 AND source_type = 'invoice' AND source_event = 'issued'
             AND booking_date >= $2::date AND booking_date <= $3::date))
        OR (source_type = 'supplier_invoice' AND source_id IN (SELECT source_id FROM billing_cost_center_source_states
           WHERE tenant_id = $1 AND source_type = 'supplier_invoice' AND source_event = 'issued'
             AND booking_date >= $2::date AND booking_date <= $3::date))
        OR (source_type = 'credit_document' AND source_id IN (SELECT c.id::text FROM billing_invoice_credit_documents c
           WHERE c.invoice_id::text IN (SELECT source_id FROM billing_cost_center_source_states
             WHERE tenant_id = $1 AND source_type = 'invoice' AND source_event = 'issued'
               AND booking_date >= $2::date AND booking_date <= $3::date)))
        OR (source_type = 'vehicle_fuel' AND source_id IN (SELECT source_id FROM billing_cost_center_source_states
           WHERE tenant_id = $1 AND source_type = 'vehicle_fuel' AND source_event = 'booked'
             AND booking_date >= $2::date AND booking_date <= $3::date))
        OR (source_type = 'collection_commission' AND source_id IN (SELECT e.id::text FROM billing_collection_case_events e
           JOIN billing_collection_cases cc ON cc.id = e.case_id
           WHERE cc.invoice_id::text IN (SELECT source_id FROM billing_cost_center_source_states
             WHERE tenant_id = $1 AND source_type = 'invoice' AND source_event = 'issued'
               AND booking_date >= $2::date AND booking_date <= $3::date)))`;
      const dependentRows: unknown[] = await manager.query(
        `DELETE FROM billing_cost_center_bookings WHERE tenant_id = $1 AND (${dependents}) RETURNING id`,
        range,
      );

      await manager.query(
        `DELETE FROM billing_cost_center_source_states WHERE tenant_id = $1 AND (${dependents})`,
        range,
      );

      const deleted: unknown[] = await manager.query(
        `DELETE FROM billing_cost_center_bookings
         WHERE tenant_id = $1 AND booking_date >= $2::date AND booking_date <= $3::date AND source_type = ANY($4)
         RETURNING id`,
        [tenantId, from, to, types],
      );

      await manager.query(
        `DELETE FROM billing_cost_center_source_states
         WHERE tenant_id = $1 AND booking_date >= $2::date AND booking_date <= $3::date AND source_type = ANY($4)`,
        [tenantId, from, to, types],
      );

      return rowCount(deleted) + rowCount(dependentRows);
    });

    // A run already in progress on this instance (job / sync) would skip the rebook: wait for it, then book.
    for (let i = 0; i < 120 && this.running; i++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    return { removed, result: await this.catchUp(tenantId) };
  }

  // ── Document events ──────────────────────────────────────────────────────

  async bookInvoiceIssued(manager: EntityManager, invoiceId: string): Promise<SourceEvent | null> {
    const [invoice] = await manager.query(
      `SELECT i.id, i.invoice_number, i.user_id, i.project_id, i.subscription_id, i.currency, i.issued_at, u.tenant_id
       FROM billing_invoices i JOIN users u ON u.id = i.user_id WHERE i.id = $1`,
      [invoiceId],
    );

    if (!invoice?.issued_at) {
      return null;
    }

    const date = toBookingDate(invoice.issued_at);
    const lines: Array<{
      id: string;
      description: string;
      line_net: string;
      addon_id: string | null;
      service_plan_id: string | null;
      cost_center_id: string | null;
      inventory_article_id: string | null;
      line_kind: string | null;
    }> = await manager.query(
      `SELECT id, description, line_net, addon_id, service_plan_id, cost_center_id, inventory_article_id, line_kind
       FROM billing_invoice_line_items WHERE invoice_id = $1 ORDER BY position`,
      [invoiceId],
    );
    const resolved = await this.resolver.resolveInvoiceLines(
      manager,
      invoice.tenant_id,
      { projectId: invoice.project_id, subscriptionId: invoice.subscription_id },
      lines.map((l) => ({
        id: l.id,
        costCenterId: l.cost_center_id,
        addonId: l.addon_id,
        servicePlanId: l.service_plan_id,
        inventoryArticleId: l.inventory_article_id,
        lineKind: l.line_kind,
        lineNet: l.line_net,
      })),
      date,
    );
    const rows = lines
      .filter((l) => toCents(l.line_net) !== 0)
      .map((l) =>
        this.row(resolved.get(l.id), {
          tenantId: invoice.tenant_id,
          bookingDate: date,
          direction: CostCenterDirection.INCOME,
          amount: fromCents(toCents(l.line_net)),
          currency: invoice.currency,
          sourceType: CostCenterSourceType.INVOICE,
          sourceId: invoice.id,
          sourceLineId: l.id,
          sourceEvent: 'issued',
          documentNumber: invoice.invoice_number,
          description: l.description,
          counterpartyType: 'customer',
          counterpartyId: invoice.user_id,
        }),
      );

    return { tenantId: invoice.tenant_id, bookingDate: date, rows };
  }

  async bookInvoiceVoided(manager: EntityManager, invoiceId: string): Promise<SourceEvent | null> {
    const [invoice] = await manager.query(
      `SELECT i.id, i.voided_at, u.tenant_id FROM billing_invoices i JOIN users u ON u.id = i.user_id WHERE i.id = $1`,
      [invoiceId],
    );

    if (!invoice?.voided_at) {
      return null;
    }

    await this.ensureBooked(manager, CostCenterSourceType.INVOICE, invoiceId, 'issued');

    const date = toBookingDate(invoice.voided_at);
    const issued = await this.bookingsOf(manager, CostCenterSourceType.INVOICE, invoiceId, 'issued');

    return {
      tenantId: invoice.tenant_id,
      bookingDate: date,
      // Reverses the issue at its own rate (no exchange difference in controlling).
      rows: issued.map((b) => ({
        ...b,
        bookingDate: date,
        amount: -b.amount,
        originalAmount: b.originalAmount === null || b.originalAmount === undefined ? null : -b.originalAmount,
        sourceEvent: 'voided',
        description: `Cancellation: ${b.description}`.slice(0, 255),
      })),
    };
  }

  /** Credit notes reduce the income of the invoice's cost centers in proportion to its booked lines. */
  async bookCreditDocument(manager: EntityManager, creditId: string): Promise<SourceEvent | null> {
    const [credit] = await manager.query(
      `SELECT c.id, c.invoice_id, c.document_number, c.credit_net, c.withdrawn_at, c.created_at, i.currency, i.user_id,
              u.tenant_id
       FROM billing_invoice_credit_documents c
       JOIN billing_invoices i ON i.id = c.invoice_id JOIN users u ON u.id = i.user_id WHERE c.id = $1`,
      [creditId],
    );

    if (!credit) {
      return null;
    }

    const date = toBookingDate(credit.withdrawn_at ?? credit.created_at);
    const parts = await this.splitByInvoice(
      manager,
      credit.tenant_id,
      credit.invoice_id,
      -Number(credit.credit_net),
      date,
    );

    return {
      tenantId: credit.tenant_id,
      bookingDate: date,
      rows: parts.map((p) =>
        this.row(p.center, {
          tenantId: credit.tenant_id,
          bookingDate: date,
          direction: CostCenterDirection.INCOME,
          amount: p.amount,
          currency: credit.currency,
          sourceType: CostCenterSourceType.CREDIT_DOCUMENT,
          sourceId: credit.id,
          sourceEvent: 'created',
          documentNumber: credit.document_number,
          description: `Credit note ${credit.document_number ?? ''}`.trim(),
          counterpartyType: 'customer',
          counterpartyId: credit.user_id,
        }),
      ),
    };
  }

  /**
   * Supplier invoice lines are expenses of their cost center. With accounting enabled, capitalized lines (fixed assets,
   * stock articles) are left out: their cost arrives as depreciation (journal) and cost of goods (stock movements).
   */
  async bookSupplierInvoiceIssued(
    manager: EntityManager,
    invoiceId: string,
    accounting = this.accountingEnabled(),
  ): Promise<SourceEvent | null> {
    const [invoice] = await manager.query(
      `SELECT s.id, s.invoice_number, s.supplier_id, s.currency, s.issue_date, s.issued_at, p.tenant_id
       FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id WHERE s.id = $1`,
      [invoiceId],
    );

    if (!invoice?.issued_at) {
      return null;
    }

    const date = toBookingDate(invoice.issue_date ?? invoice.issued_at);
    const lines: Array<{
      id: string;
      description: string;
      line_net: string;
      cost_center_id: string | null;
      inventory_article_id: string | null;
      vehicle_id: string | null;
      capitalize_as_asset: boolean;
    }> = (
      await manager.query(
        `SELECT id, description, line_net, cost_center_id, inventory_article_id, vehicle_id, capitalize_as_asset
         FROM billing_supplier_invoice_line_items WHERE invoice_id = $1 ORDER BY position`,
        [invoiceId],
      )
    ).filter(
      (l: { capitalize_as_asset: boolean; inventory_article_id: string | null }) =>
        // Stock purchases always arrive as cost of goods when withdrawn (the valuation hook prices every movement);
        // fixed assets only with accounting (depreciation entries), else they are expensed here.
        !l.inventory_article_id && (!accounting || !l.capitalize_as_asset),
    );
    const resolved = await this.resolver.resolveSupplierLines(
      manager,
      invoice.tenant_id,
      invoice.supplier_id,
      lines.map((l) => ({
        id: l.id,
        costCenterId: l.cost_center_id,
        inventoryArticleId: l.inventory_article_id,
        vehicleId: l.vehicle_id,
      })),
      date,
    );

    return {
      tenantId: invoice.tenant_id,
      bookingDate: date,
      rows: lines
        .filter((l) => toCents(l.line_net) !== 0)
        .map((l) =>
          this.row(resolved.get(l.id), {
            tenantId: invoice.tenant_id,
            bookingDate: date,
            direction: CostCenterDirection.EXPENSE,
            amount: fromCents(toCents(l.line_net)),
            currency: invoice.currency,
            sourceType: CostCenterSourceType.SUPPLIER_INVOICE,
            sourceId: invoice.id,
            sourceLineId: l.id,
            sourceEvent: 'issued',
            documentNumber: invoice.invoice_number,
            description: l.description,
            counterpartyType: 'supplier',
            counterpartyId: invoice.supplier_id,
          }),
        ),
    };
  }

  async bookSupplierInvoiceVoided(
    manager: EntityManager,
    invoiceId: string,
    accounting = this.accountingEnabled(),
  ): Promise<SourceEvent | null> {
    const [invoice] = await manager.query(
      `SELECT s.id, s.voided_at, p.tenant_id FROM billing_supplier_invoices s
       JOIN billing_supplier_profiles p ON p.id = s.supplier_id WHERE s.id = $1`,
      [invoiceId],
    );

    if (!invoice?.voided_at) {
      return null;
    }

    await this.ensureBooked(manager, CostCenterSourceType.SUPPLIER_INVOICE, invoiceId, 'issued', accounting);

    const date = toBookingDate(invoice.voided_at);
    const issued = await this.bookingsOf(manager, CostCenterSourceType.SUPPLIER_INVOICE, invoiceId, 'issued');

    return {
      tenantId: invoice.tenant_id,
      bookingDate: date,
      // Reverses the issue at its own rate (no exchange difference in controlling).
      rows: issued.map((b) => ({
        ...b,
        bookingDate: date,
        amount: -b.amount,
        originalAmount: b.originalAmount === null || b.originalAmount === undefined ? null : -b.originalAmount,
        sourceEvent: 'voided',
        description: `Cancellation: ${b.description}`.slice(0, 255),
      })),
    };
  }

  /** Valued stock withdrawals are cost of goods; returns / corrections reduce it (mirrors the accounting valuation). */
  async bookInventoryMovement(manager: EntityManager, movementId: string): Promise<SourceEvent | null> {
    const [mv] = await manager.query(
      `SELECT id, tenant_id, type, reason, article_id, document_number, total_cost, created_at, snapshot
       FROM billing_inventory_movements WHERE id = $1`,
      [movementId],
    );

    if (!mv) {
      return null;
    }

    const date = toBookingDate(mv.created_at);
    const sign = mv.type === 'withdrawal' ? 1 : -1;
    const amount = fromCents(sign * toCents(mv.total_cost));
    const center = await this.resolver.resolveArticle(manager, mv.tenant_id, mv.article_id, date);
    const article = (mv.snapshot as { article?: { name?: string } } | null)?.article?.name ?? '';

    return {
      tenantId: mv.tenant_id,
      bookingDate: date,
      rows:
        toCents(amount) === 0
          ? []
          : [
              this.row(center, {
                tenantId: mv.tenant_id,
                bookingDate: date,
                direction: CostCenterDirection.EXPENSE,
                amount,
                currency: this.functionalCurrency(),
                sourceType: CostCenterSourceType.INVENTORY_MOVEMENT,
                sourceId: mv.id,
                sourceEvent: 'booked',
                documentNumber: mv.document_number,
                description: `${sign > 0 ? 'Cost of goods' : 'Stock return'} ${article}`.trim().slice(0, 255),
              }),
            ],
    };
  }

  /**
   * Fleet fuel / charging entry paid without a supplier invoice: expense (net) of the vehicle's cost center (explicit
   * entry cost center → vehicle default → tenant default), dated on the refuelling day.
   */
  async bookVehicleFuel(manager: EntityManager, entryId: string): Promise<SourceEvent | null> {
    const [entry] = await manager.query(
      `SELECT f.id, f.tenant_id, f.vehicle_id, f.entry_number, f.fueled_at, f.amount_net, f.currency, f.cost_center_id,
              f.payment_method, f.supplier_invoice_id, f.energy_type, v.license_plate
         FROM billing_vehicle_fuel_entries f JOIN billing_vehicles v ON v.id = f.vehicle_id WHERE f.id = $1`,
      [entryId],
    );

    if (!entry || entry.payment_method === 'supplier_invoice' || entry.supplier_invoice_id) {
      return null;
    }

    const date = toBookingDate(entry.fueled_at);
    const center = await this.resolver.resolveVehicle(
      manager,
      entry.tenant_id,
      entry.cost_center_id,
      entry.vehicle_id,
      date,
    );
    const amount = fromCents(toCents(entry.amount_net));

    return {
      tenantId: entry.tenant_id,
      bookingDate: date,
      rows:
        toCents(amount) === 0
          ? []
          : [
              this.row(center, {
                tenantId: entry.tenant_id,
                bookingDate: date,
                direction: CostCenterDirection.EXPENSE,
                amount,
                currency: entry.currency,
                sourceType: CostCenterSourceType.VEHICLE_FUEL,
                sourceId: entry.id,
                sourceEvent: 'booked',
                documentNumber: entry.entry_number,
                description: `Fuel ${entry.license_plate} (${entry.energy_type})`.slice(0, 255),
              }),
            ],
    };
  }

  /**
   * Carrier cost of a shipment (`<shipment id>:<revision>`): reverses the bookings of earlier revisions and books the
   * current cost (net) as an expense of the goods' cost center (explicit → plan → article → tenant default), dated on
   * the day it was entered. A stale revision books nothing (a newer one follows).
   */
  async bookShipmentCarrierCost(manager: EntityManager, sourceId: string): Promise<SourceEvent | null> {
    const [shipmentId, revisionText] = sourceId.split(':');
    const revision = Number(revisionText);
    const [shipment] = await manager.query(
      `SELECT s.id, s.tenant_id, s.shipment_number, s.carrier_cost_net, s.carrier_cost_currency, s.carrier_cost_center_id,
              s.carrier_cost_revision, s.updated_at,
              (SELECT r.article_id FROM billing_inventory_withdrawal_requests r
                 WHERE r.shipment_id = s.id ORDER BY r.created_at LIMIT 1) AS article_id,
              (SELECT sub.plan_id FROM billing_inventory_withdrawal_requests r
                 JOIN billing_subscriptions sub ON sub.id = r.subscription_id
                 WHERE r.shipment_id = s.id ORDER BY r.created_at LIMIT 1) AS plan_id
         FROM billing_shipments s WHERE s.id = $1`,
      [shipmentId],
    );

    if (!shipment || Number(shipment.carrier_cost_revision) !== revision) {
      return null;
    }

    const date = toBookingDate(shipment.updated_at);
    const reversals: CostCenterBookingRow[] = [];

    for (let previous = 1; previous < revision; previous++) {
      const previousId = `${shipmentId}:${previous}`;

      for (const booked of await this.bookingsOf(
        manager,
        CostCenterSourceType.SHIPMENT_CARRIER_COST,
        previousId,
        'booked',
      )) {
        reversals.push({
          ...booked,
          sourceId,
          bookingDate: date,
          amount: -booked.amount,
          originalAmount:
            booked.originalAmount === null || booked.originalAmount === undefined ? null : -booked.originalAmount,
          sourceEvent: 'booked',
          description: `Correction: ${booked.description}`.slice(0, 255),
        });
      }
    }

    const amount = fromCents(toCents(shipment.carrier_cost_net ?? 0));
    const center =
      toCents(amount) === 0
        ? undefined
        : await this.resolver.resolveShipment(
            manager,
            shipment.tenant_id,
            shipment.carrier_cost_center_id,
            { planId: shipment.plan_id, articleId: shipment.article_id },
            date,
          );

    return {
      tenantId: shipment.tenant_id,
      bookingDate: date,
      rows: [
        ...reversals,
        ...(toCents(amount) === 0 || !shipment.carrier_cost_currency
          ? []
          : [
              this.row(center, {
                tenantId: shipment.tenant_id,
                bookingDate: date,
                direction: CostCenterDirection.EXPENSE,
                amount,
                currency: shipment.carrier_cost_currency,
                sourceType: CostCenterSourceType.SHIPMENT_CARRIER_COST,
                sourceId,
                sourceEvent: 'booked',
                documentNumber: shipment.shipment_number,
                description: `Carrier cost ${shipment.shipment_number}`.slice(0, 255),
              }),
            ]),
      ],
    };
  }

  /** Voided fuel entry: the booking in reverse at its own rate, dated on the void date. */
  async bookVehicleFuelVoided(manager: EntityManager, entryId: string): Promise<SourceEvent | null> {
    const [entry] = await manager.query(
      `SELECT id, tenant_id, voided_at FROM billing_vehicle_fuel_entries WHERE id = $1`,
      [entryId],
    );

    if (!entry?.voided_at) {
      return null;
    }

    const date = toBookingDate(entry.voided_at);
    const booked = await this.bookingsOf(manager, CostCenterSourceType.VEHICLE_FUEL, entryId, 'booked');

    return {
      tenantId: entry.tenant_id,
      bookingDate: date,
      rows: booked.map((b) => ({
        ...b,
        bookingDate: date,
        amount: -b.amount,
        originalAmount: b.originalAmount === null || b.originalAmount === undefined ? null : -b.originalAmount,
        sourceEvent: 'voided',
        description: `Cancellation: ${b.description}`.slice(0, 255),
      })),
    };
  }

  /** Collection commission is an expense of the cost centers the underlying invoice was booked on. */
  async bookCollectionCommission(manager: EntityManager, eventId: string): Promise<SourceEvent | null> {
    const [event] = await manager.query(
      `SELECT e.id, e.tenant_id, e.commission, e.occurred_at, c.invoice_id, c.currency, c.number, c.user_id
       FROM billing_collection_case_events e JOIN billing_collection_cases c ON c.id = e.case_id WHERE e.id = $1`,
      [eventId],
    );

    if (!event) {
      return null;
    }

    const date = toBookingDate(event.occurred_at);
    const parts = await this.splitByInvoice(manager, event.tenant_id, event.invoice_id, Number(event.commission), date);

    return {
      tenantId: event.tenant_id,
      bookingDate: date,
      rows: parts.map((p) =>
        this.row(p.center, {
          tenantId: event.tenant_id,
          bookingDate: date,
          direction: CostCenterDirection.EXPENSE,
          amount: p.amount,
          currency: event.currency,
          sourceType: CostCenterSourceType.COLLECTION_COMMISSION,
          sourceId: event.id,
          sourceEvent: 'booked',
          documentNumber: event.number,
          description: `Collection commission ${event.number ?? ''}`.trim(),
          counterpartyType: 'customer',
          counterpartyId: event.user_id,
        }),
      ),
    };
  }

  /** Revenue / expense lines of accounting entries without a document of their own (bank, fees, manual, assets). */
  async bookJournalEntry(manager: EntityManager, entryId: string): Promise<SourceEvent | null> {
    const [entry] = await manager.query(
      `SELECT id, tenant_id, posting_date::text AS posting_date, document_number, description, source_type
       FROM billing_accounting_journal_entries WHERE id = $1`,
      [entryId],
    );

    if (!entry?.tenant_id) {
      return null;
    }

    const lines: Array<{
      id: string;
      debit: string | null;
      credit: string | null;
      cost_center: string | null;
      description: string | null;
      type: string;
      tenant_id: string | null;
    }> = await manager.query(
      `SELECT l.id, l.debit, l.credit, l.cost_center, l.description, l.tenant_id, a.type
       FROM billing_accounting_journal_lines l JOIN billing_accounting_accounts a ON a.id = l.account_id
       WHERE l.entry_id = $1 AND a.type IN ('revenue', 'expense') ORDER BY l.line_no`,
      [entryId],
    );
    const rows: CostCenterBookingRow[] = [];

    for (const line of lines) {
      const tenantId = line.tenant_id ?? entry.tenant_id;

      if (tenantId !== entry.tenant_id) {
        continue;
      }

      const net = toCents(line.debit) - toCents(line.credit);
      const income = line.type === 'revenue';
      const amount = fromCents(income ? -net : net);

      if (toCents(amount) === 0) {
        continue;
      }

      rows.push(
        this.row(await this.resolver.resolveJournalLine(manager, tenantId, line.cost_center, entry.posting_date), {
          tenantId,
          bookingDate: entry.posting_date,
          direction: income ? CostCenterDirection.INCOME : CostCenterDirection.EXPENSE,
          amount,
          currency: this.functionalCurrency(),
          sourceType: CostCenterSourceType.JOURNAL,
          sourceId: entry.id,
          sourceLineId: line.id,
          sourceEvent: 'posted',
          documentNumber: entry.document_number,
          description: (line.description || entry.description || entry.source_type || '').slice(0, 255),
        }),
      );
    }

    return { tenantId: entry.tenant_id, bookingDate: entry.posting_date, rows };
  }

  // ── Manual bookings ──────────────────────────────────────────────────────

  /**
   * Inserts booking rows in the given transaction. Rows in another currency are converted to the functional currency
   * at the rate of their booking date (accounting exchange rates: ECB reference rates, manual rates win); without a
   * rate this throws, so the document stays unbooked and the next catch-up tries again.
   */
  async insertRows(manager: EntityManager, rows: CostCenterBookingRow[]): Promise<void> {
    const converted = await this.toFunctional(manager, rows);

    for (const chunk of chunks(converted, 100)) {
      const values: unknown[] = [];
      const tuples = chunk.map((r, i) => {
        const base = i * 25;

        values.push(
          r.tenantId,
          r.costCenterId,
          r.bookingDate,
          r.direction,
          fromCents(toCents(r.amount)).toFixed(2),
          r.currency,
          r.originalAmount === null || r.originalAmount === undefined
            ? null
            : fromCents(toCents(r.originalAmount)).toFixed(2),
          r.originalCurrency ?? null,
          r.fxRate ?? null,
          r.fxRateDate ?? null,
          r.sourceType,
          r.sourceId,
          r.sourceLineId ?? null,
          r.sourceEvent,
          r.origin,
          r.documentNumber?.slice(0, 64) ?? null,
          (r.description ?? '').slice(0, 255),
          r.counterpartyType ?? null,
          r.counterpartyId ?? null,
          r.groupId ?? null,
          r.allocationRunId ?? null,
          r.reversalOfGroupId ?? null,
          r.reversed ?? false,
          r.createdByUserId ?? null,
          new Date(),
        );

        return `(${Array.from({ length: 25 }, (_, k) => `$${base + k + 1}`).join(', ')})`;
      });

      await manager.query(
        `INSERT INTO billing_cost_center_bookings
           (tenant_id, cost_center_id, booking_date, direction, amount, currency, original_amount, original_currency,
            fx_rate, fx_rate_date, source_type, source_id, source_line_id,
            source_event, origin, document_number, description, counterparty_type, counterparty_id, group_id,
            allocation_run_id, reversal_of_group_id, reversed, created_by_user_id, created_at)
         VALUES ${tuples.join(', ')}`,
        values,
      );
    }
  }

  newGroupId(): string {
    return randomUUID();
  }

  /**
   * Foreign-currency documents not booked yet (in practice: waiting for an exchange rate of their booking date; the
   * catch-up books them as soon as one exists). `tenantId` null = every tenant.
   */
  async pendingConversion(tenantId: string | null): Promise<{ documents: number; currencies: string[] }> {
    const params: unknown[] = [this.functionalCurrency()];

    if (tenantId) params.push(tenantId);

    const tenant = (column: string) => (tenantId ? `AND ${column} = $2` : '');
    const unbooked = (type: string, id: string, event: string) =>
      `NOT EXISTS (SELECT 1 FROM billing_cost_center_source_states x
                   WHERE x.source_type = '${type}' AND x.source_id = ${id}::text AND x.source_event = '${event}')`;
    const rows: Array<{ currency: string; documents: number }> = await this.dataSource.query(
      `SELECT UPPER(currency) AS currency, COUNT(*)::int AS documents FROM (
         SELECT i.currency FROM billing_invoices i JOIN users u ON u.id = i.user_id
         WHERE i.status <> 'draft' AND i.issued_at IS NOT NULL AND UPPER(i.currency) <> $1 ${tenant('u.tenant_id')}
           AND ${unbooked('invoice', 'i.id', 'issued')}
         UNION ALL
         SELECT s.currency FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id
         WHERE s.status <> 'draft' AND s.issued_at IS NOT NULL AND UPPER(s.currency) <> $1 ${tenant('p.tenant_id')}
           AND ${unbooked('supplier_invoice', 's.id', 'issued')}
         UNION ALL
         SELECT i.currency FROM billing_invoice_credit_documents c
         JOIN billing_invoices i ON i.id = c.invoice_id JOIN users u ON u.id = i.user_id
         WHERE c.credit_net <> 0 AND UPPER(i.currency) <> $1 ${tenant('u.tenant_id')}
           AND ${unbooked('credit_document', 'c.id', 'created')}
         UNION ALL
         SELECT c.currency FROM billing_collection_case_events e JOIN billing_collection_cases c ON c.id = e.case_id
         WHERE e.commission IS NOT NULL AND e.commission > 0 AND UPPER(c.currency) <> $1 ${tenant('e.tenant_id')}
           AND ${unbooked('collection_commission', 'e.id', 'booked')}
       ) pending GROUP BY UPPER(currency) ORDER BY 1`,
      params,
    );

    return {
      documents: rows.reduce((sum, r) => sum + Number(r.documents), 0),
      currencies: rows.map((r) => r.currency),
    };
  }

  /** Converts foreign-currency rows (already converted rows, e.g. cancellation copies, are kept as they are). */
  private async toFunctional(manager: EntityManager, rows: CostCenterBookingRow[]): Promise<CostCenterBookingRow[]> {
    const functional = this.functionalCurrency();
    const rates = new Map<string, Promise<{ rate: number; rateDate: string }>>();
    const out: CostCenterBookingRow[] = [];

    for (const row of rows) {
      const currency = (row.currency || functional).trim().toUpperCase();

      if (currency === functional || row.originalCurrency) {
        out.push({ ...row, currency: functional });
        continue;
      }

      if (!this.fx) {
        throw new Error(`No exchange rates available to convert ${currency}`);
      }

      const key = `${currency}|${row.bookingDate}`;
      let lookup = rates.get(key);

      if (!lookup) {
        lookup = this.fx.getRate(currency, row.bookingDate, manager);
        rates.set(key, lookup);
      }

      const { rate, rateDate } = await lookup;

      out.push({
        ...row,
        amount: convertToFunctional(row.amount, rate),
        currency: functional,
        originalAmount: row.amount,
        originalCurrency: currency,
        fxRate: rate,
        fxRateDate: rateDate,
      });
    }

    return out;
  }

  /**
   * Bookings stored before amounts were converted (or after the functional currency changed): removes the automatic
   * bookings of every document with such a row, so this run books them again (converted).
   */
  private async dropUnconverted(tenantId: string | null): Promise<number> {
    const params: unknown[] = [this.functionalCurrency(), [...COST_CENTER_AUTOMATIC_SOURCE_TYPES]];

    if (tenantId) params.push(tenantId);

    return await this.dataSource.transaction(async (manager) => {
      const sources: Array<{ source_type: string; source_id: string }> = await manager.query(
        `SELECT DISTINCT source_type, source_id FROM billing_cost_center_bookings
         WHERE currency <> $1 AND source_type = ANY($2) ${tenantId ? 'AND tenant_id = $3' : ''}
         LIMIT 500`,
        params,
      );

      if (sources.length === 0) return 0;

      const types = sources.map((x) => x.source_type);
      const ids = sources.map((x) => x.source_id);
      const pairs = `(source_type, source_id) IN (SELECT * FROM unnest($1::varchar[], $2::varchar[]))`;

      await manager.query(`DELETE FROM billing_cost_center_bookings WHERE ${pairs}`, [types, ids]);
      await manager.query(`DELETE FROM billing_cost_center_source_states WHERE ${pairs}`, [types, ids]);

      return sources.length;
    });
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private async each(
    sql: string,
    tenantId: string | null,
    [sourceType, sourceEvent]: [CostCenterSourceType, string],
    book: (manager: EntityManager, id: string) => Promise<SourceEvent | null>,
    extraParams: unknown[] = [],
  ): Promise<number> {
    let count = 0;
    const failed = new Set<string>();
    const params = tenantId ? [tenantId, ...extraParams] : extraParams;

    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const fetched: string[] = (await this.dataSource.query(sql, params)).map((r: { id: string }) => r.id);
      const ids = fetched.filter((id) => !failed.has(id));

      for (const id of ids) {
        try {
          const booked = await this.dataSource.transaction(async (manager) => {
            const event = await book(manager, id);

            return event ? await this.persistMarked(manager, event, sourceType, id, sourceEvent) : false;
          });

          if (booked) {
            count++;
          }
        } catch (error) {
          failed.add(id);
          this.logger.warn(
            `Cost center booking ${sourceType}:${id}:${sourceEvent} failed: ${(error as Error).message}`,
          );
        }
      }

      if (ids.length === 0 || fetched.length < BATCH) {
        break;
      }
    }

    return count;
  }

  /** Books an event inline when a dependent event (void, credit note) comes first. */
  private async ensureBooked(
    manager: EntityManager,
    sourceType: CostCenterSourceType,
    id: string,
    event: string,
    accounting?: boolean,
  ): Promise<void> {
    const exists = await manager.query(
      `SELECT 1 FROM billing_cost_center_source_states WHERE source_type = $1 AND source_id = $2 AND source_event = $3`,
      [sourceType, id, event],
    );

    if (exists.length > 0) {
      return;
    }

    const booked =
      sourceType === CostCenterSourceType.INVOICE
        ? await this.bookInvoiceIssued(manager, id)
        : await this.bookSupplierInvoiceIssued(manager, id, accounting);

    if (booked) {
      await this.persistMarked(manager, booked, sourceType, id, event);
    }
  }

  private async persistMarked(
    manager: EntityManager,
    event: SourceEvent,
    sourceType: string,
    sourceId: string,
    sourceEvent: string,
  ): Promise<boolean> {
    const marker = await manager.query(
      `INSERT INTO billing_cost_center_source_states (tenant_id, source_type, source_id, source_event, booking_date)
       VALUES ($1, $2, $3, $4, $5::date)
       ON CONFLICT (source_type, source_id, source_event) DO NOTHING RETURNING id`,
      [event.tenantId, sourceType, sourceId, sourceEvent, event.bookingDate],
    );

    if (rowCount(marker) === 0) {
      return false;
    }

    await this.insertRows(manager, event.rows);

    return true;
  }

  private async bookingsOf(
    manager: EntityManager,
    sourceType: CostCenterSourceType,
    sourceId: string,
    sourceEvent: string,
  ): Promise<CostCenterBookingRow[]> {
    const rows: Array<Record<string, string | null>> = await manager.query(
      `SELECT tenant_id, cost_center_id, direction, amount, currency, original_amount, original_currency, fx_rate,
              fx_rate_date::text AS fx_rate_date, source_line_id, origin, document_number, description,
              counterparty_type, counterparty_id
       FROM billing_cost_center_bookings WHERE source_type = $1 AND source_id = $2 AND source_event = $3`,
      [sourceType, sourceId, sourceEvent],
    );

    return rows.map((r) => ({
      tenantId: r.tenant_id as string,
      costCenterId: r.cost_center_id,
      bookingDate: '',
      direction: r.direction as CostCenterDirection,
      amount: Number(r.amount),
      currency: r.currency as string,
      originalAmount: r.original_amount === null || r.original_amount === undefined ? null : Number(r.original_amount),
      originalCurrency: r.original_currency ?? null,
      fxRate: r.fx_rate === null || r.fx_rate === undefined ? null : Number(r.fx_rate),
      fxRateDate: r.fx_rate_date ?? null,
      sourceType,
      sourceId,
      sourceLineId: r.source_line_id,
      sourceEvent,
      origin: r.origin as CostCenterOrigin,
      documentNumber: r.document_number,
      description: r.description ?? '',
      counterpartyType: r.counterparty_type,
      counterpartyId: r.counterparty_id,
    }));
  }

  /**
   * Splits an amount along the cost centers of an invoice's booked income (largest remainder in cents). Falls back to
   * the tenant default when the invoice has no booked income.
   */
  private async splitByInvoice(
    manager: EntityManager,
    tenantId: string,
    invoiceId: string,
    amount: number,
    date: string,
  ): Promise<Array<{ center: ResolvedCostCenter; amount: number }>> {
    const total = toCents(amount);

    if (total === 0) {
      return [];
    }

    await this.ensureBooked(manager, CostCenterSourceType.INVOICE, invoiceId, 'issued');

    const weights: Array<{ cost_center_id: string | null; number: string | null; amount: string }> =
      await manager.query(
        `SELECT b.cost_center_id, c.number, SUM(b.amount)::text AS amount
       FROM billing_cost_center_bookings b LEFT JOIN billing_cost_centers c ON c.id = b.cost_center_id
       WHERE b.source_type = 'invoice' AND b.source_id = $1 AND b.source_event = 'issued'
       GROUP BY b.cost_center_id, c.number HAVING SUM(b.amount) > 0 ORDER BY 3 DESC`,
        [invoiceId],
      );
    const sum = weights.reduce((s, w) => s + toCents(w.amount), 0);

    if (sum <= 0) {
      const fallback = await this.resolver.tenantDefault(manager, tenantId, date);

      return [
        {
          center: fallback
            ? { costCenterId: fallback.id, number: fallback.number, origin: CostCenterOrigin.TENANT_DEFAULT }
            : { costCenterId: null, number: null, origin: CostCenterOrigin.UNASSIGNED },
          amount: fromCents(total),
        },
      ];
    }

    const shares = weights.map((w) => {
      const exact = (total * toCents(w.amount)) / sum;

      return { w, cents: Math.trunc(exact), rest: Math.abs(exact - Math.trunc(exact)) };
    });
    let remainder = total - shares.reduce((s, x) => s + x.cents, 0);
    const step = Math.sign(remainder);

    for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
      if (remainder === 0) {
        break;
      }

      share.cents += step;
      remainder -= step;
    }

    return shares
      .filter((s) => s.cents !== 0)
      .map((s) => ({
        center: {
          costCenterId: s.w.cost_center_id,
          number: s.w.number,
          origin: s.w.cost_center_id ? CostCenterOrigin.DOCUMENT : CostCenterOrigin.UNASSIGNED,
        },
        amount: fromCents(s.cents),
      }));
  }

  private row(
    center: ResolvedCostCenter | undefined,
    data: Omit<CostCenterBookingRow, 'costCenterId' | 'origin'>,
  ): CostCenterBookingRow {
    return {
      ...data,
      costCenterId: center?.costCenterId ?? null,
      origin: center?.origin ?? CostCenterOrigin.UNASSIGNED,
    };
  }

  private accountingEnabled(): boolean {
    try {
      return this.accountingConfig?.isEnabled() ?? false;
    } catch {
      return false;
    }
  }

  private functionalCurrency(): string {
    return ((process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY ?? 'EUR').trim().toUpperCase() || 'EUR').slice(0, 3);
  }
}

/** Document amount to functional currency (`rate` = units per 1 functional currency), sign-symmetric cent rounding. */
export function convertToFunctional(amount: number, rate: number): number {
  const cents = Math.round((Math.abs(amount) / rate) * 100);

  return (amount < 0 ? -cents : cents) / 100;
}

function rowCount(result: unknown): number {
  if (Array.isArray(result)) {
    // pg DELETE/UPDATE … RETURNING via query(): [rows, count]
    if (result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
      return result[1];
    }

    return result.length;
  }

  return 0;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }

  return out;
}
