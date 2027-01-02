import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { SUPPLIERS, type SupplierRecord, type SuppliersApi } from '@decabill/profiles-api';
import { EXCHANGE_RATES, type ExchangeRatesApi, TaxMode } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import {
  AccountingAccountRole as R,
  CanonicalTaxCode as C,
  TaxCodeKind,
} from '@forepath/decabill/backend/util-contributor-host';
import { FALLBACK_OUTPUT_LANGUAGE } from '@forepath/shared/backend';
import { publishAfterCommit } from '@forepath/shared/backend/util-database';
import { allocateCents, fromCents, toCents } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { SettlementDocumentType, SettlementSource, SettlementType } from '../../constants/settlement.constants';
import { CostCenterResolverService } from '../../cost-centers/services/cost-center-resolver.service';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { InvoiceCreditDocumentEntity } from '../../entities/invoice-credit-document.entity';
import { InvoiceLineItemEntity } from '../../entities/invoice-line-item.entity';
import { InvoiceEntity } from '../../entities/invoice.entity';
import { SupplierInvoiceLineItemEntity } from '../../entities/supplier-invoice-line-item.entity';
import { SupplierInvoiceEntity } from '../../entities/supplier-invoice.entity';
import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { AccountingEventsService } from '../../notifications/accounting/accounting-events.service';
import { SHIPPING_LINE_KIND } from '../../shipping/constants/shipping.constants';
import {
  CounterpartyType,
  JournalEntryKind,
  JournalLinkRole,
  JournalLinkType,
  JournalSourceType,
} from '../constants/accounting.constants';
import { AccountingAccountEntity } from '../entities/accounting-account.entity';
import { AccountingJournalEntryEntity } from '../entities/accounting-journal-entry.entity';
import { AccountingTaxCodeEntity } from '../entities/accounting-tax-code.entity';
import type { AccountingPostingPort } from '../ports/accounting-posting.port';

import { AccountingChartService } from './accounting-chart.service';
import { AccountingConfigService } from './accounting-config.service';
import { AccountingFiscalYearService } from './accounting-fiscal-year.service';
import { AccountingFixedAssetService } from './accounting-fixed-asset.service';
import { AccountingJournalService, type JournalLineInput, type PostEntryInput } from './accounting-journal.service';

/** Revenue role per canonical output tax code. */
const REVENUE_ROLE_BY_TAX_CODE: Record<string, R> = {
  [C.OUT_STANDARD]: R.REVENUE_STANDARD,
  [C.OUT_REDUCED]: R.REVENUE_REDUCED,
  [C.OUT_REDUCED_2]: R.REVENUE_REDUCED,
  [C.OUT_ZERO]: R.REVENUE_TAX_FREE,
  [C.OUT_EU_REVERSE_CHARGE]: R.REVENUE_EU_REVERSE_CHARGE,
  [C.OUT_OSS]: R.REVENUE_OSS,
  [C.OUT_EXPORT_SERVICES]: R.REVENUE_THIRD_COUNTRY,
  [C.OUT_NON_TAXABLE]: R.REVENUE_THIRD_COUNTRY,
};

interface TaxGroup {
  taxCode: AccountingTaxCodeEntity;
  rate: number;
  net: number;
  tax: number;
  /** Revenue / expense account. */
  accountId: string;
  /** Cost center number (journal line `cost_center`, DATEV KOST1). */
  costCenter: string | null;
}

/** Signed line builder: positive = debit, negative = credit (functional currency). */
type DocumentFxConversion = ((amount: number) => number) & { rate: number; currency: string; foreign: boolean };

class EntryBuilder {
  readonly lines: JournalLineInput[] = [];

  add(accountId: string, amount: number, extra: Omit<JournalLineInput, 'accountId' | 'debit' | 'credit'> = {}): void {
    const cents = toCents(amount);

    if (cents === 0) {
      return;
    }

    this.lines.push({
      accountId,
      ...(cents > 0 ? { debit: fromCents(cents) } : { credit: fromCents(-cents) }),
      ...extra,
    });
  }

  /**
   * Adds a line from a document-currency amount: converted with `conv` (sign-symmetric rounding) and, for foreign
   * currencies, with the original amount / currency kept on the line (DATEV WKZ fields, FEC Montantdevise, SAF-T
   * CurrencyAmount, XAF currency).
   */
  addFx(
    accountId: string,
    conv: DocumentFxConversion,
    original: number,
    extra: Omit<JournalLineInput, 'accountId' | 'debit' | 'credit'> = {},
  ): void {
    const functional = Math.sign(original) * conv(Math.abs(original));

    this.add(
      accountId,
      functional,
      conv.foreign
        ? { ...extra, originalAmount: Math.round(original * 100) / 100, originalCurrency: conv.currency }
        : extra,
    );
  }

  imbalanceCents(): number {
    return this.lines.reduce((sum, l) => sum + toCents(l.debit ?? 0) - toCents(l.credit ?? 0), 0);
  }
}

/**
 * Turns billing events into journal entries (implements the posting port the billing services call inside their
 * transactions). Every call is idempotent and never throws: errors roll back to a savepoint and are recorded as
 * posting issues for the catch-up job.
 */
/** Roles added after charts were created: provisioned from the chart's template on first use. */
const LATE_TEMPLATE_ROLES = new Set<R>([
  R.DEFAULT_INTEREST_INCOME,
  R.DUNNING_CHARGES_INCOME,
  R.COLLECTION_COSTS,
  R.VEHICLE_COSTS,
]);
/** Journal texts of the supplier settlement kinds that are booked (payments, reversals, refunds, cash discounts). */
const SUPPLIER_SETTLEMENT_TEXT_KEYS: Partial<Record<SettlementType, string>> = {
  [SettlementType.PAYMENT]: 'booking.supplierPayment',
  [SettlementType.PAYMENT_REVERSAL]: 'booking.supplierPaymentReversal',
  [SettlementType.REFUND]: 'booking.supplierRefund',
  [SettlementType.DISCOUNT]: 'booking.supplierDiscount',
};

@Injectable()
export class AccountingPostingService implements AccountingPostingPort {
  private readonly logger = new Logger(AccountingPostingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AccountingConfigService,
    private readonly charts: AccountingChartService,
    private readonly fiscalYears: AccountingFiscalYearService,
    private readonly journal: AccountingJournalService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly assets: AccountingFixedAssetService,
    @Inject(SUPPLIERS) private readonly suppliers: SuppliersApi<EntityManager>,
    @Optional() private readonly costCenters?: CostCenterResolverService,
    @Optional() private readonly notifications?: AccountingEventsService,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly outputLanguage?: OutputLanguageApi,
  ) {}

  /**
   * Generated journal text in the tenant default language at posting time (stored on the entry, so it never changes
   * afterwards). Document numbers stay as given.
   */
  private text(key: string, params: Record<string, unknown> = {}): string {
    const language = this.outputLanguage?.defaultLanguage() ?? FALLBACK_OUTPUT_LANGUAGE;

    return BILLING_MESSAGES.translate(language, key, params).trim();
  }

  async onInvoiceIssued(manager: EntityManager, invoiceId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.INVOICE, invoiceId, 'issued', async () => {
      const invoice = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: invoiceId } });

      return await this.buildInvoiceEntry(manager, invoice, 1, 'issued', toBookingDate(invoice.issuedAt));
    });
  }

  async onInvoiceVoided(manager: EntityManager, invoiceId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.INVOICE, invoiceId, 'voided', async () => {
      const invoice = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: invoiceId } });
      const voidDate = toBookingDate(invoice.voidedAt ?? new Date());
      const issuedKey = AccountingJournalService.automaticKey(JournalSourceType.INVOICE, invoiceId, 'issued');
      const issuedEntry = await this.journal.findByKey(issuedKey, manager);

      if (issuedEntry) {
        await this.journal.reverse(
          issuedEntry.id,
          {
            documentDate: voidDate,
            reason: this.text('booking.invoiceVoided', { number: invoice.invoiceNumber ?? invoice.id }),
            idempotencyKey: AccountingJournalService.automaticKey(JournalSourceType.INVOICE, invoiceId, 'voided'),
          },
          manager,
        );

        return null;
      }

      // Issued before the bookkeeping start (opening item): book the cancellation in full at the void date.
      return await this.buildInvoiceEntry(manager, invoice, -1, 'voided', voidDate);
    });
  }

  async onCreditDocumentCreated(manager: EntityManager, creditDocumentId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.CREDIT_DOCUMENT, creditDocumentId, 'created', async () => {
      const credit = await manager
        .getRepository(InvoiceCreditDocumentEntity)
        .findOneOrFail({ where: { id: creditDocumentId } });
      const invoice = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: credit.invoiceId } });
      const date = toBookingDate(credit.withdrawnAt);

      if (this.beforeStart(date)) {
        return null;
      }

      const chartId = await this.chartFor(date, manager);
      const tenantId = await this.customerTenant(manager, invoice.userId);
      const net = Number(credit.creditNet);
      const tax = credit.creditTax != null ? Number(credit.creditTax) : Number(credit.creditGross) - net;
      const rate = credit.taxRate != null ? Number(credit.taxRate) : net !== 0 ? (tax / net) * 100 : 0;
      const taxCode = await this.outputTaxCode(manager, chartId, invoice.taxMode ?? null, rate);
      const revenueAccount = await this.revenueAccountFor(manager, chartId, taxCode);
      // At the invoice's rate: the credit note mirrors (part of) the original booking, so the open item clears
      // without a currency residual.
      const conv = await this.fxFor(invoice.currency, toBookingDate(invoice.issuedAt), manager);
      const builder = new EntryBuilder();
      const party = this.customerParty(invoice);
      const gross = Number(credit.creditGross);
      const grossF = conv(gross);
      const netF = conv(net);
      const foreign = conv.foreign ? { originalCurrency: conv.currency } : {};

      builder.add(revenueAccount, netF, {
        ...this.taxLineExtra(invoice, taxCode, rate, 'base'),
        tenantId,
        ...(conv.foreign ? { ...foreign, originalAmount: net } : {}),
      });

      if (taxCode.accountId && toCents(tax) !== 0) {
        builder.add(taxCode.accountId, grossF - netF, {
          ...this.taxLineExtra(invoice, taxCode, rate, 'tax'),
          tenantId,
          ...(conv.foreign ? { ...foreign, originalAmount: Math.round((gross - net) * 100) / 100 } : {}),
        });
      }

      builder.add(await this.role(manager, chartId, R.RECEIVABLES), -grossF, {
        ...party,
        openItemId: invoice.id,
        tenantId,
        ...(conv.foreign ? { ...foreign, originalAmount: -gross } : {}),
      });

      return this.entry({
        documentDate: date,
        documentNumber: credit.documentNumber,
        externalReference: invoice.customerOrderReference ?? null,
        description: this.text('booking.creditNote', {
          number: credit.documentNumber,
          invoice: invoice.invoiceNumber ?? invoice.id,
        }),
        sourceType: JournalSourceType.CREDIT_DOCUMENT,
        sourceId: credit.id,
        sourceEvent: 'created',
        tenantId,
        currency: invoice.currency,
        fxRate: conv.rate,
        lines: await this.balance(manager, chartId, builder),
        links: [
          { linkType: JournalLinkType.CREDIT_DOCUMENT, targetId: credit.id, role: JournalLinkRole.SOURCE },
          { linkType: JournalLinkType.INVOICE, targetId: invoice.id, role: JournalLinkRole.SETTLES },
        ],
      });
    });
  }

  async onSettlementApplied(manager: EntityManager, settlementId: string): Promise<void> {
    const settlement = await manager.getRepository(DocumentSettlementEntity).findOne({ where: { id: settlementId } });

    if (!settlement) {
      return;
    }

    // Credit notes book their own entry; transfers are booked once, on the receiving side. Migrated settlements
    // (recorded before accounting existed) are booked like any other from the start date on: earlier ones are part of
    // the reconstructed opening items, later ones must clear the receivables / payables of booked documents.
    if (settlement.type === SettlementType.CREDIT || settlement.type === SettlementType.CREDIT_TRANSFER_OUT) {
      return;
    }

    await this.safely(manager, JournalSourceType.SETTLEMENT, settlementId, settlement.type, async () =>
      settlement.documentType === SettlementDocumentType.INVOICE
        ? await this.buildCustomerSettlementEntry(manager, settlement)
        : await this.buildSupplierSettlementEntry(manager, settlement),
    );
  }

  async onSupplierInvoiceIssued(manager: EntityManager, supplierInvoiceId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.SUPPLIER_INVOICE, supplierInvoiceId, 'issued', async () => {
      const invoice = await manager
        .getRepository(SupplierInvoiceEntity)
        .findOneOrFail({ where: { id: supplierInvoiceId } });

      return await this.buildSupplierInvoiceEntry(
        manager,
        invoice,
        1,
        'issued',
        toBookingDate(invoice.issueDate ?? invoice.issuedAt),
      );
    });
  }

  async onSupplierInvoiceVoided(manager: EntityManager, supplierInvoiceId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.SUPPLIER_INVOICE, supplierInvoiceId, 'voided', async () => {
      const invoice = await manager
        .getRepository(SupplierInvoiceEntity)
        .findOneOrFail({ where: { id: supplierInvoiceId } });
      const voidDate = toBookingDate(invoice.voidedAt ?? new Date());
      const issuedEntry = await this.journal.findByKey(
        AccountingJournalService.automaticKey(JournalSourceType.SUPPLIER_INVOICE, supplierInvoiceId, 'issued'),
        manager,
      );

      if (issuedEntry) {
        await this.journal.reverse(
          issuedEntry.id,
          {
            documentDate: voidDate,
            reason: this.text('booking.supplierInvoiceVoided', { number: invoice.invoiceNumber ?? invoice.id }),
            idempotencyKey: AccountingJournalService.automaticKey(
              JournalSourceType.SUPPLIER_INVOICE,
              supplierInvoiceId,
              'voided',
            ),
          },
          manager,
        );

        return null;
      }

      return await this.buildSupplierInvoiceEntry(manager, invoice, -1, 'voided', voidDate);
    });
  }

  /**
   * Dunning charges collected with a payment: the payment credited the receivable with more than the principal, the
   * excess becomes income. No VAT: default interest and dunning charges are damages, not consideration for a supply.
   */
  private async addDunningChargeLines(
    manager: EntityManager,
    chartId: string,
    builder: EntryBuilder,
    role: R,
    params: {
      receivables: string;
      invoiceConv: DocumentFxConversion;
      cashConv: DocumentFxConversion;
      amount: number;
      arExtra: Omit<JournalLineInput, 'accountId' | 'debit' | 'credit'>;
      tenantId: string | null;
    },
  ): Promise<void> {
    const income = await this.role(manager, chartId, role);

    builder.addFx(params.receivables, params.invoiceConv, params.amount, params.arExtra);
    builder.addFx(income, params.cashConv, -params.amount, { tenantId: params.tenantId });
    await this.addFxDifference(manager, chartId, builder, params.tenantId);
  }

  /**
   * Commission a collection agency retained from a payout: the payout settlement booked the gross amount to the bank,
   * the commission moves the retained part to collection costs (bank receives the net amount).
   */
  async onCollectionCommission(manager: EntityManager, eventId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.COLLECTION_EVENT, eventId, 'commission', async () => {
      const rows: Array<{
        commission: string | null;
        occurred_at: Date;
        tenant_id: string;
        number: string;
        currency: string;
        invoice_id: string;
        user_id: string;
        settlement_id: string | null;
      }> = await manager.query(
        `SELECT e.commission, e.occurred_at, e.tenant_id, e.settlement_id, c.number, c.currency, c.invoice_id, c.user_id
           FROM billing_collection_case_events e
           JOIN billing_collection_cases c ON c.id = e.case_id
          WHERE e.id = $1`,
        [eventId],
      );
      const row = rows[0];
      const commission = Number(row?.commission ?? 0);

      if (!row || !(commission > 0)) {
        return null;
      }

      const date = toBookingDate(row.occurred_at);

      if (this.beforeStart(date)) {
        return null;
      }

      const chartId = await this.chartFor(date, manager);
      const conv = await this.fxFor(row.currency, date, manager);
      const costs = await this.role(manager, chartId, R.COLLECTION_COSTS);
      const bank = await this.role(manager, chartId, R.BANK);
      const builder = new EntryBuilder();

      builder.addFx(costs, conv, commission, { tenantId: row.tenant_id });
      builder.addFx(bank, conv, -commission, { tenantId: row.tenant_id });

      return this.entry({
        documentDate: date,
        documentNumber: row.number,
        description: this.text('booking.collectionCommission', { number: row.number }),
        sourceType: JournalSourceType.COLLECTION_EVENT,
        sourceId: eventId,
        sourceEvent: 'commission',
        tenantId: row.tenant_id,
        currency: row.currency,
        fxRate: conv.rate,
        lines: await this.balance(manager, chartId, builder),
        links: [
          { linkType: JournalLinkType.INVOICE, targetId: row.invoice_id, role: JournalLinkRole.RELATED },
          ...(row.settlement_id
            ? [{ linkType: JournalLinkType.SETTLEMENT, targetId: row.settlement_id, role: JournalLinkRole.RELATED }]
            : []),
        ],
      });
    });
  }

  /**
   * Fleet fuel / charging entry paid in cash, from the bank or privately: vehicle costs (net, cost center of the vehicle)
   * + input VAT ↔ cash / bank / owner contributions. Entries covered by a supplier invoice book nothing here.
   */
  async onVehicleFuelEntryBooked(manager: EntityManager, entryId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.VEHICLE_FUEL, entryId, 'booked', async () => {
      const rows: Array<{
        entry_number: string;
        tenant_id: string;
        vehicle_id: string;
        fueled_at: Date;
        amount_gross: string;
        amount_net: string;
        vat_amount: string;
        vat_rate: string;
        currency: string;
        payment_method: string;
        supplier_invoice_id: string | null;
        cost_center_id: string | null;
        license_plate: string;
        expense_account_number: string | null;
      }> = await manager.query(
        `SELECT f.entry_number, f.tenant_id, f.vehicle_id, f.fueled_at, f.amount_gross, f.amount_net, f.vat_amount,
                f.vat_rate, f.currency, f.payment_method, f.supplier_invoice_id, f.cost_center_id,
                v.license_plate, v.expense_account_number
           FROM billing_vehicle_fuel_entries f JOIN billing_vehicles v ON v.id = f.vehicle_id
          WHERE f.id = $1`,
        [entryId],
      );
      const row = rows[0];

      if (!row || row.payment_method === 'supplier_invoice' || row.supplier_invoice_id) {
        return null;
      }

      const date = toBookingDate(row.fueled_at);

      if (this.beforeStart(date)) {
        return null;
      }

      const chartId = await this.chartFor(date, manager);
      const conv = await this.fxFor(row.currency, date, manager);
      const rate = Number(row.vat_rate);
      const net = Number(row.amount_net);
      const tax = Number(row.vat_amount);
      const gross = Number(row.amount_gross);
      const expense = await this.vehicleExpenseAccount(manager, chartId, row.expense_account_number);
      const center = this.costCenters
        ? await this.costCenters.resolveVehicle(manager, row.tenant_id, row.cost_center_id, row.vehicle_id, date)
        : null;
      const taxCode = await this.inputTaxCode(manager, chartId, rate);
      const credit = await this.role(
        manager,
        chartId,
        row.payment_method === 'cash' ? R.CASH : row.payment_method === 'owner' ? R.OWNER_CONTRIBUTIONS : R.BANK,
      );
      const builder = new EntryBuilder();
      const description = this.text('booking.fuel', { licensePlate: row.license_plate, number: row.entry_number });

      builder.addFx(expense, conv, net, {
        taxCodeId: taxCode.id,
        taxRate: rate,
        taxRole: 'base',
        tenantId: row.tenant_id,
        description,
        costCenter: center?.number ?? null,
      });

      if (taxCode.accountId && toCents(tax) !== 0) {
        builder.addFx(taxCode.accountId, conv, tax, {
          taxCodeId: taxCode.id,
          taxRate: rate,
          taxRole: 'tax',
          tenantId: row.tenant_id,
        });
      }

      builder.addFx(credit, conv, -gross, { tenantId: row.tenant_id });

      return this.entry({
        documentDate: date,
        documentNumber: row.entry_number,
        description,
        sourceType: JournalSourceType.VEHICLE_FUEL,
        sourceId: entryId,
        sourceEvent: 'booked',
        tenantId: row.tenant_id,
        currency: row.currency,
        fxRate: conv.rate,
        lines: await this.balance(manager, chartId, builder),
        links: [
          { linkType: JournalLinkType.VEHICLE_FUEL_ENTRY, targetId: entryId, role: JournalLinkRole.SOURCE },
          { linkType: JournalLinkType.VEHICLE, targetId: row.vehicle_id, role: JournalLinkRole.RELATED },
        ],
      });
    });
  }

  /** Voided fuel entry: reversal of its booking (dated on the void date). */
  async onVehicleFuelEntryVoided(manager: EntityManager, entryId: string): Promise<void> {
    await this.safely(manager, JournalSourceType.VEHICLE_FUEL, entryId, 'voided', async () => {
      const rows: Array<{ entry_number: string; voided_at: Date | null }> = await manager.query(
        `SELECT entry_number, voided_at FROM billing_vehicle_fuel_entries WHERE id = $1`,
        [entryId],
      );
      const booked = await this.journal.findByKey(
        AccountingJournalService.automaticKey(JournalSourceType.VEHICLE_FUEL, entryId, 'booked'),
        manager,
      );

      if (!rows[0]?.voided_at || !booked) {
        return null;
      }

      await this.journal.reverse(
        booked.id,
        {
          documentDate: toBookingDate(rows[0].voided_at),
          reason: this.text('booking.fuelEntryVoided', { number: rows[0].entry_number }),
          idempotencyKey: AccountingJournalService.automaticKey(JournalSourceType.VEHICLE_FUEL, entryId, 'voided'),
        },
        manager,
      );

      return null;
    });
  }

  /** Tenant setting `BILLING_SHIPPING_REVENUE_ACCOUNT` (an active account of the chart), else null (regular revenue). */
  private async shippingRevenueAccount(manager: EntityManager, chartId: string): Promise<string | null> {
    const number = process.env.BILLING_SHIPPING_REVENUE_ACCOUNT?.trim();

    if (!number) {
      return null;
    }

    const account = await this.charts.findAccountByNumber(chartId, number, manager);

    return account?.isActive ? account.id : null;
  }

  /** Vehicle's account → tenant setting → vehicle costs role (chart template) → default expense. */
  private async vehicleExpenseAccount(
    manager: EntityManager,
    chartId: string,
    vehicleAccount: string | null,
  ): Promise<string> {
    for (const number of [vehicleAccount, process.env.BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT]) {
      const value = number?.trim();

      if (value) {
        const account = await this.charts.findAccountByNumber(chartId, value, manager);

        if (account?.isActive) {
          return account.id;
        }
      }
    }

    const role = await this.charts.ensureTemplateRole(chartId, R.VEHICLE_COSTS, manager);

    if (role?.isActive) {
      return role.id;
    }

    return await this.role(manager, chartId, R.EXPENSE_DEFAULT);
  }

  /** Implemented by the inventory valuation extension (registered later in the module). */
  async onInventoryMovementBooked(manager: EntityManager, movementId: string): Promise<void> {
    if (this.inventoryHandler) {
      await this.safely(manager, JournalSourceType.INVENTORY_MOVEMENT, movementId, 'booked', async () =>
        this.inventoryHandler ? await this.inventoryHandler(manager, movementId) : null,
      );
    }
  }

  /** Inventory valuation registers its posting builder here (avoids a module cycle). */
  inventoryHandler?: (manager: EntityManager, movementId: string) => Promise<PostEntryInput | null>;

  // ── Builders ──────────────────────────────────────────────────────────────

  private async buildInvoiceEntry(
    manager: EntityManager,
    invoice: InvoiceEntity,
    sign: 1 | -1,
    event: string,
    date: string,
  ): Promise<PostEntryInput | null> {
    if (this.beforeStart(toBookingDate(invoice.issuedAt))) {
      // Pre-start invoices are opening items; only their later cancellation is booked (sign −1).
      if (sign === 1) {
        return null;
      }
    }

    const chartId = await this.chartFor(date, manager);
    const tenantId = await this.customerTenant(manager, invoice.userId);
    const lines = await manager.getRepository(InvoiceLineItemEntity).find({ where: { invoiceId: invoice.id } });
    const centers = this.costCenters
      ? await this.costCenters.resolveInvoiceLines(
          manager,
          tenantId,
          { projectId: invoice.projectId, subscriptionId: invoice.subscriptionId },
          lines,
          toBookingDate(invoice.issuedAt),
        )
      : null;
    const groups = await this.outputGroups(manager, chartId, invoice, lines, centers);
    const conv = await this.fxFor(invoice.currency, toBookingDate(invoice.issuedAt), manager);
    const builder = new EntryBuilder();
    const party = this.customerParty(invoice);
    const serviceDate = date;

    for (const group of groups) {
      builder.addFx(group.accountId, conv, -sign * group.net, {
        ...this.taxLineExtra(invoice, group.taxCode, group.rate, 'base'),
        tenantId,
        serviceDate,
        costCenter: group.costCenter,
      });

      if (group.taxCode.accountId && toCents(group.tax) !== 0) {
        builder.addFx(group.taxCode.accountId, conv, -sign * group.tax, {
          ...this.taxLineExtra(invoice, group.taxCode, group.rate, 'tax'),
          tenantId,
        });
      }
    }

    builder.addFx(await this.role(manager, chartId, R.RECEIVABLES), conv, sign * Number(invoice.totalGross), {
      ...party,
      openItemId: invoice.id,
      tenantId,
    });

    return this.entry({
      documentDate: date,
      documentNumber: invoice.invoiceNumber ?? null,
      externalReference: invoice.customerOrderReference ?? null,
      description: this.text(sign === 1 ? 'booking.invoice' : 'booking.invoiceCancellation', {
        number: invoice.invoiceNumber ?? invoice.id,
      }),
      sourceType: JournalSourceType.INVOICE,
      sourceId: invoice.id,
      sourceEvent: event,
      tenantId,
      currency: invoice.currency,
      fxRate: conv.rate,
      lines: await this.balance(manager, chartId, builder),
      links: [
        { linkType: JournalLinkType.INVOICE, targetId: invoice.id, role: JournalLinkRole.SOURCE },
        ...(invoice.subscriptionId
          ? [
              {
                linkType: JournalLinkType.SUBSCRIPTION,
                targetId: invoice.subscriptionId,
                role: JournalLinkRole.RELATED,
              },
            ]
          : []),
        ...(invoice.projectId
          ? [{ linkType: JournalLinkType.PROJECT, targetId: invoice.projectId, role: JournalLinkRole.RELATED }]
          : []),
        ...(invoice.offerId
          ? [{ linkType: JournalLinkType.OFFER, targetId: invoice.offerId, role: JournalLinkRole.RELATED }]
          : []),
      ],
    });
  }

  private async buildCustomerSettlementEntry(
    manager: EntityManager,
    settlement: DocumentSettlementEntity,
  ): Promise<PostEntryInput | null> {
    const date = toBookingDate(settlement.occurredAt);

    if (this.beforeStart(date)) {
      return null;
    }

    const invoice = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: settlement.documentId } });
    const chartId = await this.chartFor(date, manager);
    const tenantId = await this.customerTenant(manager, invoice.userId);
    const receivables = await this.role(manager, chartId, R.RECEIVABLES);
    const party = this.customerParty(invoice);
    const amount = Number(settlement.amount);
    // Receivable side at the invoice's booking rate, cash side at the settlement date's rate (difference = FX).
    const invoiceConv = await this.fxFor(invoice.currency, toBookingDate(invoice.issuedAt), manager);
    const cashConv = await this.fxFor(invoice.currency, date, manager);
    const builder = new EntryBuilder();
    const arExtra = { ...party, openItemId: invoice.id, tenantId };
    let description: string;

    switch (settlement.type) {
      case SettlementType.PAYMENT:
      case SettlementType.PAYMENT_REVERSAL:

      case SettlementType.REFUND: {
        const cashAccount = await this.cashAccountFor(manager, chartId, settlement);
        const inflow = settlement.type === SettlementType.PAYMENT ? 1 : -1;

        builder.addFx(cashAccount, cashConv, inflow * amount, { tenantId });
        builder.addFx(receivables, invoiceConv, -inflow * amount, arExtra);
        await this.addFxDifference(manager, chartId, builder, tenantId);
        description =
          settlement.type === SettlementType.PAYMENT
            ? this.text('booking.payment', { number: invoice.invoiceNumber })
            : settlement.type === SettlementType.REFUND
              ? this.text('booking.refund', { number: invoice.invoiceNumber })
              : this.text('booking.paymentReversal', { number: invoice.invoiceNumber });
        break;
      }

      case SettlementType.WRITE_OFF:

      case SettlementType.WRITE_OFF_REVERSAL:

      case SettlementType.DISCOUNT: {
        const role = settlement.type === SettlementType.DISCOUNT ? R.CASH_DISCOUNTS_GRANTED : R.BAD_DEBT;
        const target = await this.role(manager, chartId, role);
        const lines = await manager.getRepository(InvoiceLineItemEntity).find({ where: { invoiceId: invoice.id } });
        const groups = await this.outputGroups(manager, chartId, invoice, lines);
        const total = Number(invoice.totalGross);
        // A reversal books the same lines the other way round.
        const sign = settlement.type === SettlementType.WRITE_OFF_REVERSAL ? -1 : 1;
        const amountF = invoiceConv(amount);
        // VAT correction (§ 17 UStG) proportional to the invoice's tax groups.
        const weights = groups.map((g) => g.net + g.tax);
        const parts = allocateCents(toCents(amountF), weights.length ? weights : [total]);

        groups.forEach((group, i) => {
          const gross = fromCents(parts[i]);
          const share = group.net + group.tax !== 0 ? group.tax / (group.net + group.tax) : 0;
          const tax = Math.round(gross * share * 100) / 100;

          builder.add(target, sign * (gross - tax), {
            ...this.taxLineExtra(invoice, group.taxCode, group.rate, 'base'),
            tenantId,
          });

          if (group.taxCode.accountId && toCents(tax) !== 0) {
            builder.add(group.taxCode.accountId, sign * tax, {
              ...this.taxLineExtra(invoice, group.taxCode, group.rate, 'tax'),
              tenantId,
            });
          }
        });

        if (groups.length === 0) {
          builder.add(target, sign * amountF, { tenantId });
        }

        builder.add(receivables, -sign * amountF, arExtra);
        description = this.text(
          settlement.type === SettlementType.WRITE_OFF
            ? 'booking.writeOff'
            : settlement.type === SettlementType.WRITE_OFF_REVERSAL
              ? 'booking.writeOffReversed'
              : 'booking.cashDiscount',
          {
            number: invoice.invoiceNumber,
          },
        );
        break;
      }

      case SettlementType.DEFAULT_INTEREST: {
        await this.addDunningChargeLines(manager, chartId, builder, R.DEFAULT_INTEREST_INCOME, {
          receivables,
          invoiceConv,
          cashConv,
          amount,
          arExtra,
          tenantId,
        });
        description = this.text('booking.defaultInterest', { number: invoice.invoiceNumber });
        break;
      }

      case SettlementType.INTEREST_REVERSAL: {
        await this.addDunningChargeLines(manager, chartId, builder, R.DEFAULT_INTEREST_INCOME, {
          receivables,
          invoiceConv,
          cashConv,
          amount: -amount,
          arExtra,
          tenantId,
        });
        description = this.text('booking.defaultInterestReversed', { number: invoice.invoiceNumber });
        break;
      }

      case SettlementType.DUNNING_CHARGE_REVERSAL: {
        await this.addDunningChargeLines(manager, chartId, builder, R.DUNNING_CHARGES_INCOME, {
          receivables,
          invoiceConv,
          cashConv,
          amount: -amount,
          arExtra,
          tenantId,
        });
        description = this.text('booking.dunningChargesReversed', { number: invoice.invoiceNumber });
        break;
      }

      case SettlementType.DUNNING_CHARGE: {
        await this.addDunningChargeLines(manager, chartId, builder, R.DUNNING_CHARGES_INCOME, {
          receivables,
          invoiceConv,
          cashConv,
          amount,
          arExtra,
          tenantId,
        });
        description = this.text('booking.dunningCharges', { number: invoice.invoiceNumber });
        break;
      }

      case SettlementType.CREDIT_TRANSFER_IN: {
        if (!settlement.relatedDocumentId) {
          return null;
        }

        const amountF = invoiceConv(amount);

        builder.add(receivables, amountF, { ...party, openItemId: settlement.relatedDocumentId, tenantId });
        builder.add(receivables, -amountF, arExtra);
        description = this.text('booking.customerCreditApplied', { number: invoice.invoiceNumber });
        break;
      }

      default:
        return null;
    }

    return this.entry({
      documentDate: date,
      documentNumber: invoice.invoiceNumber ?? null,
      externalReference: invoice.customerOrderReference ?? null,
      description: description.trim(),
      sourceType: JournalSourceType.SETTLEMENT,
      sourceId: settlement.id,
      sourceEvent: settlement.type,
      tenantId,
      currency: invoice.currency,
      fxRate: cashConv.rate,
      lines: await this.balance(manager, chartId, builder),
      links: [
        { linkType: JournalLinkType.SETTLEMENT, targetId: settlement.id, role: JournalLinkRole.SOURCE },
        { linkType: JournalLinkType.INVOICE, targetId: invoice.id, role: JournalLinkRole.SETTLES },
        ...(settlement.paymentAttemptId
          ? [
              {
                linkType: JournalLinkType.PAYMENT_ATTEMPT,
                targetId: settlement.paymentAttemptId,
                role: JournalLinkRole.RELATED,
              },
            ]
          : []),
        ...(settlement.paymentRefundId
          ? [
              {
                linkType: JournalLinkType.PAYMENT_REFUND,
                targetId: settlement.paymentRefundId,
                role: JournalLinkRole.RELATED,
              },
            ]
          : []),
        ...(settlement.bankTransactionId
          ? [
              {
                linkType: JournalLinkType.BANK_TRANSACTION,
                targetId: settlement.bankTransactionId,
                role: JournalLinkRole.RECEIPT,
              },
            ]
          : []),
        ...(settlement.relatedDocumentId
          ? [
              {
                linkType: JournalLinkType.INVOICE,
                targetId: settlement.relatedDocumentId,
                role: JournalLinkRole.RELATED,
              },
            ]
          : []),
      ],
    });
  }

  private async buildSupplierInvoiceEntry(
    manager: EntityManager,
    invoice: SupplierInvoiceEntity,
    sign: 1 | -1,
    event: string,
    date: string,
  ): Promise<PostEntryInput | null> {
    if (sign === 1 && this.beforeStart(date)) {
      return null;
    }

    const chartId = await this.chartFor(date, manager);
    const supplier = await this.getSupplier(invoice.supplierId, manager);
    const tenantId = supplier.tenantId;
    const lines = await manager.getRepository(SupplierInvoiceLineItemEntity).find({ where: { invoiceId: invoice.id } });
    const conv = await this.fxFor(invoice.currency, toBookingDate(invoice.issueDate ?? invoice.issuedAt), manager);
    const builder = new EntryBuilder();
    const party = {
      counterpartyType: CounterpartyType.SUPPLIER,
      counterpartyId: supplier.id,
      euVatId: invoice.supplierVatId ?? null,
    };
    const reverseCharge = this.supplierReverseChargeCode(invoice);
    const defaultExpense = await this.supplierExpenseAccount(manager, chartId, supplier, reverseCharge);
    const centers = this.costCenters
      ? await this.costCenters.resolveSupplierLines(manager, tenantId, supplier.id, lines, date)
      : null;

    for (const line of lines) {
      const net = conv(Number(line.lineNet));
      const accountId =
        (sign === 1 ? await this.capitalizedAccount(manager, chartId, invoice, line, net, date, tenantId) : null) ??
        (await this.lineAccount(manager, chartId, line)) ??
        defaultExpense;
      const rate = Number(line.taxRate);

      if (reverseCharge) {
        const taxCode = await this.requireTaxCode(manager, chartId, reverseCharge);
        const rcRate = taxCode.rate != null ? Number(taxCode.rate) : 0;
        const rcTax = Math.round(net * rcRate) / 100;

        builder.addFx(accountId, conv, sign * Number(line.lineNet), {
          taxCodeId: taxCode.id,
          taxRate: rcRate,
          taxRole: 'base',
          tenantId,
          description: line.description,
          costCenter: centers?.get(line.id)?.number ?? null,
        });

        if (taxCode.accountId && taxCode.reverseAccountId && toCents(rcTax) !== 0) {
          builder.add(taxCode.accountId, sign * rcTax, {
            taxCodeId: taxCode.id,
            taxRate: rcRate,
            taxRole: 'reverse_tax',
            tenantId,
          });
          builder.add(taxCode.reverseAccountId, -sign * rcTax, {
            taxCodeId: taxCode.id,
            taxRate: rcRate,
            taxRole: 'tax',
            tenantId,
          });
        }

        continue;
      }

      const taxCode = await this.inputTaxCode(manager, chartId, rate);

      builder.addFx(accountId, conv, sign * Number(line.lineNet), {
        taxCodeId: taxCode.id,
        taxRate: rate,
        taxRole: 'base',
        tenantId,
        description: line.description,
        costCenter: centers?.get(line.id)?.number ?? null,
      });

      if (taxCode.accountId && toCents(Number(line.lineTax)) !== 0) {
        builder.addFx(taxCode.accountId, conv, sign * Number(line.lineTax), {
          taxCodeId: taxCode.id,
          taxRate: rate,
          taxRole: 'tax',
          tenantId,
        });
      }
    }

    const payable = reverseCharge ? Number(invoice.subtotalNet) : Number(invoice.totalGross);

    builder.addFx(await this.role(manager, chartId, R.PAYABLES), conv, -sign * payable, {
      ...party,
      openItemId: invoice.id,
      tenantId,
    });

    return this.entry({
      documentDate: date,
      documentNumber: invoice.invoiceNumber ?? null,
      externalReference: invoice.ourOrderReference ?? null,
      description: this.text(sign === 1 ? 'booking.supplierInvoice' : 'booking.supplierInvoiceCancellation', {
        number: invoice.invoiceNumber,
      }),
      sourceType: JournalSourceType.SUPPLIER_INVOICE,
      sourceId: invoice.id,
      sourceEvent: event,
      tenantId,
      currency: invoice.currency,
      fxRate: conv.rate,
      lines: await this.balance(manager, chartId, builder),
      links: [{ linkType: JournalLinkType.SUPPLIER_INVOICE, targetId: invoice.id, role: JournalLinkRole.SOURCE }],
    });
  }

  private async buildSupplierSettlementEntry(
    manager: EntityManager,
    settlement: DocumentSettlementEntity,
  ): Promise<PostEntryInput | null> {
    const date = toBookingDate(settlement.occurredAt);

    if (this.beforeStart(date)) {
      return null;
    }

    const invoice = await manager
      .getRepository(SupplierInvoiceEntity)
      .findOneOrFail({ where: { id: settlement.documentId } });
    const supplier = await this.getSupplier(invoice.supplierId, manager);
    const chartId = await this.chartFor(date, manager);
    const payables = await this.role(manager, chartId, R.PAYABLES);
    const invoiceConv = await this.fxFor(
      invoice.currency,
      toBookingDate(invoice.issueDate ?? invoice.issuedAt),
      manager,
    );
    const cashConv = await this.fxFor(invoice.currency, date, manager);
    const amount = Number(settlement.amount);
    const builder = new EntryBuilder();
    const apExtra = {
      counterpartyType: CounterpartyType.SUPPLIER,
      counterpartyId: supplier.id,
      openItemId: invoice.id,
      tenantId: supplier.tenantId,
    };

    if (
      settlement.type === SettlementType.PAYMENT ||
      settlement.type === SettlementType.PAYMENT_REVERSAL ||
      settlement.type === SettlementType.REFUND
    ) {
      const outflow = settlement.type === SettlementType.PAYMENT ? 1 : -1;
      const cashAccount = await this.cashAccountFor(manager, chartId, settlement);

      builder.addFx(payables, invoiceConv, outflow * amount, apExtra);
      builder.addFx(cashAccount, cashConv, -outflow * amount, { tenantId: supplier.tenantId });
      await this.addFxDifference(manager, chartId, builder, supplier.tenantId);
    } else if (settlement.type === SettlementType.DISCOUNT) {
      const discount = await this.role(manager, chartId, R.CASH_DISCOUNTS_RECEIVED);
      const amountF = invoiceConv(amount);

      builder.add(payables, amountF, apExtra);

      if (this.supplierReverseChargeCode(invoice)) {
        // Reverse charge: no input VAT was paid to the supplier; the discount only reduces the expense.
        builder.add(discount, -amountF, { tenantId: supplier.tenantId });
      } else {
        // Input VAT correction (§ 17 UStG) per tax rate of the invoice, with tax codes so it reaches the VAT return.
        const lines = await manager
          .getRepository(SupplierInvoiceLineItemEntity)
          .find({ where: { invoiceId: invoice.id } });
        const byRate = new Map<number, { net: number; tax: number }>();

        for (const line of lines) {
          const rate = Number(line.taxRate);
          const group = byRate.get(rate) ?? { net: 0, tax: 0 };

          group.net += Number(line.lineNet);
          group.tax += Number(line.lineTax);
          byRate.set(rate, group);
        }

        const groups = [...byRate.entries()].filter(([, g]) => g.net + g.tax !== 0);
        const parts = allocateCents(toCents(amountF), groups.length ? groups.map(([, g]) => g.net + g.tax) : [1]);

        if (groups.length === 0) {
          builder.add(discount, -amountF, { tenantId: supplier.tenantId });
        }

        for (const [i, [rate, group]] of groups.entries()) {
          const gross = fromCents(parts[i]);
          const tax = Math.round(gross * (group.tax / (group.net + group.tax)) * 100) / 100;
          const taxCode = await this.inputTaxCode(manager, chartId, rate);

          builder.add(discount, -(gross - tax), {
            taxCodeId: taxCode.id,
            taxRate: rate,
            taxRole: 'base',
            tenantId: supplier.tenantId,
          });

          if (taxCode.accountId && toCents(tax) !== 0) {
            builder.add(taxCode.accountId, -tax, {
              taxCodeId: taxCode.id,
              taxRate: rate,
              taxRole: 'tax',
              tenantId: supplier.tenantId,
            });
          }
        }
      }
    } else {
      return null;
    }

    return this.entry({
      documentDate: date,
      documentNumber: invoice.invoiceNumber ?? null,
      externalReference: invoice.ourOrderReference ?? null,
      description: this.text(SUPPLIER_SETTLEMENT_TEXT_KEYS[settlement.type] ?? 'booking.supplierPayment', {
        number: invoice.invoiceNumber,
      }),
      sourceType: JournalSourceType.SETTLEMENT,
      sourceId: settlement.id,
      sourceEvent: settlement.type,
      tenantId: supplier.tenantId,
      currency: invoice.currency,
      fxRate: cashConv.rate,
      lines: await this.balance(manager, chartId, builder),
      links: [
        { linkType: JournalLinkType.SETTLEMENT, targetId: settlement.id, role: JournalLinkRole.SOURCE },
        { linkType: JournalLinkType.SUPPLIER_INVOICE, targetId: invoice.id, role: JournalLinkRole.SETTLES },
        ...(settlement.bankTransactionId
          ? [
              {
                linkType: JournalLinkType.BANK_TRANSACTION,
                targetId: settlement.bankTransactionId,
                role: JournalLinkRole.RECEIPT,
              },
            ]
          : []),
      ],
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /**
   * Posts inside a savepoint; failures are recorded as posting issues (never propagated to billing). Every accounting
   * statement — the idempotency lookup, the posting and the issue bookkeeping — runs in its own savepoint: in Postgres a
   * failed statement would otherwise abort the surrounding billing transaction.
   */
  async safely(
    manager: EntityManager,
    sourceType: JournalSourceType,
    sourceId: string,
    event: string,
    build: () => Promise<PostEntryInput | null>,
  ): Promise<void> {
    if (!this.config.isEnabled()) {
      return;
    }

    const key = AccountingJournalService.automaticKey(sourceType, sourceId, event);

    try {
      await this.inSavepoint(manager, async () => {
        if (await this.journal.findByKey(key, manager)) {
          await this.resolveIssue(manager, key);

          return;
        }

        const input = await build();

        if (input && input.lines.length > 0) {
          // Zero-value documents (e.g. fully discounted invoices) have nothing to book.
          await this.journal.post({ ...input, idempotencyKey: key }, manager);
        }

        await this.resolveIssue(manager, key);
      });
    } catch (error) {
      const message = (error as Error).message ?? String(error);

      this.logger.warn(`Posting ${key} failed: ${message}`);

      try {
        await this.inSavepoint(manager, async () => {
          await this.recordIssue(manager, key, sourceType, sourceId, event, message);
        });
      } catch (issueError) {
        this.logger.error(`Could not record posting issue ${key}: ${(issueError as Error).message}`);
      }
    }
  }

  /** Runs `work` in a savepoint of the active transaction (rolled back on failure, then rethrown). */
  private async inSavepoint(manager: EntityManager, work: () => Promise<void>): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) {
      await work();

      return;
    }

    const savepoint = `acc_${Math.random().toString(36).slice(2, 10)}`;

    await manager.query(`SAVEPOINT ${savepoint}`);

    try {
      await work();
      await manager.query(`RELEASE SAVEPOINT ${savepoint}`);
    } catch (error) {
      await manager.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      throw error;
    }
  }

  private async resolveIssue(manager: EntityManager, key: string): Promise<void> {
    const result: unknown = await manager.query(
      `UPDATE billing_accounting_posting_issues SET resolved_at = now(), updated_at = now()
       WHERE idempotency_key = $1 AND resolved_at IS NULL
       RETURNING id, source_type, source_id, source_event, tenant_id, attempts, resolved_at`,
      [key],
    );

    // Only a row that actually was open (pg returns `[rows, count]` for UPDATE … RETURNING).
    for (const row of issueRows(result)) {
      this.publishIssue('accounting.posting_issue.resolved', manager, row);
    }
  }

  private async recordIssue(
    manager: EntityManager,
    key: string,
    sourceType: JournalSourceType,
    sourceId: string,
    event: string,
    error: string,
  ): Promise<void> {
    const result: unknown = await manager.query(
      `INSERT INTO billing_accounting_posting_issues (idempotency_key, source_type, source_id, source_event, error)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (idempotency_key) DO UPDATE
         SET error = EXCLUDED.error, attempts = billing_accounting_posting_issues.attempts + 1,
             resolved_at = NULL, updated_at = now()
       RETURNING id, source_type, source_id, source_event, tenant_id, attempts, resolved_at, (xmax = 0) AS inserted`,
      [key, sourceType, sourceId, event.slice(0, 48), error.slice(0, 4000)],
    );

    // First failed attempt only (retries update the same row).
    for (const row of issueRows(result).filter((r) => r.inserted === true)) {
      this.publishIssue('accounting.posting_issue.created', manager, row);
    }
  }

  /** Posting issue webhook, sent once the surrounding (billing) transaction committed. Never the error text. */
  private publishIssue(
    type: 'accounting.posting_issue.created' | 'accounting.posting_issue.resolved',
    manager: EntityManager,
    row: PostingIssueRow,
  ): void {
    const publisher = this.notifications;

    if (!publisher) {
      return;
    }

    publishAfterCommit(manager, () =>
      publisher.publishAccountingPostingIssue(type, {
        id: row.id,
        sourceType: row.source_type as JournalSourceType,
        sourceId: row.source_id,
        sourceEvent: row.source_event,
        tenantId: row.tenant_id ?? null,
        attempts: Number(row.attempts),
        resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
      }),
    );
  }

  private entry(input: Omit<PostEntryInput, 'kind'>): PostEntryInput {
    return { ...input, kind: JournalEntryKind.AUTOMATIC };
  }

  private beforeStart(date: string): boolean {
    return date < this.config.getConfig().startDate;
  }

  private async chartFor(date: string, manager: EntityManager): Promise<string> {
    const target = await this.fiscalYears.resolvePostingTarget(date, manager);

    return target.fiscalYear.chartId;
  }

  private async role(manager: EntityManager, chartId: string, role: R): Promise<string> {
    if (LATE_TEMPLATE_ROLES.has(role)) {
      await this.charts.ensureTemplateRole(chartId, role, manager);
    }

    return (await this.charts.requireAccountByRole(chartId, role, manager)).id;
  }

  private async customerTenant(manager: EntityManager, userId: string): Promise<string | null> {
    const rows: Array<{ tenant_id: string }> = await manager.query(`SELECT tenant_id FROM users WHERE id = $1`, [
      userId,
    ]);

    return rows[0]?.tenant_id ?? null;
  }

  private customerParty(invoice: InvoiceEntity) {
    return {
      counterpartyType: CounterpartyType.CUSTOMER,
      counterpartyId: invoice.userId,
      euVatId: invoice.buyerVatId ?? null,
    };
  }

  private taxLineExtra(
    invoice: InvoiceEntity,
    taxCode: AccountingTaxCodeEntity,
    rate: number,
    role: 'base' | 'tax',
  ): Partial<JournalLineInput> {
    const euCountry =
      taxCode.oss || taxCode.ecSalesList ? (invoice.taxCountryCode ?? invoice.buyerCountry ?? null) : null;

    return {
      taxCodeId: taxCode.id,
      taxRate: rate,
      taxRole: role,
      euCountry,
      euVatId: taxCode.ecSalesList ? (invoice.buyerVatId ?? null) : null,
    };
  }

  /** Groups invoice lines by tax code and rate (net and tax summed from the frozen line amounts). */
  private async outputGroups(
    manager: EntityManager,
    chartId: string,
    invoice: InvoiceEntity,
    lines: InvoiceLineItemEntity[],
    centers: Map<string, { number: string | null }> | null = null,
  ): Promise<TaxGroup[]> {
    const groups = new Map<string, TaxGroup>();
    // Shipping charges with domestic VAT: own revenue account when the tenant set one (same tax code, same VAT).
    const shippingAccountId =
      (!invoice.taxMode || invoice.taxMode === TaxMode.DOMESTIC_VAT) &&
      lines.some((line) => line.lineKind === SHIPPING_LINE_KIND)
        ? await this.shippingRevenueAccount(manager, chartId)
        : null;

    for (const line of lines) {
      const rate = Number(line.taxRate);
      const taxCode = await this.outputTaxCode(manager, chartId, invoice.taxMode ?? null, rate);
      const costCenter = centers?.get(line.id)?.number ?? null;
      const shippingAccount = line.lineKind === SHIPPING_LINE_KIND ? shippingAccountId : null;
      const key = `${taxCode.id}:${rate}:${costCenter ?? ''}:${shippingAccount ?? ''}`;
      const group = groups.get(key) ?? {
        taxCode,
        rate,
        net: 0,
        tax: 0,
        accountId: shippingAccount ?? (await this.revenueAccountFor(manager, chartId, taxCode)),
        costCenter,
      };

      group.net = fromCents(toCents(group.net) + toCents(Number(line.lineNet)));
      group.tax = fromCents(toCents(group.tax) + toCents(Number(line.lineTax)));
      groups.set(key, group);
    }

    return [...groups.values()];
  }

  /** Output tax code from the invoice's frozen tax mode and the line rate. */
  async outputTaxCode(
    manager: EntityManager,
    chartId: string,
    taxMode: TaxMode | string | null,
    rate: number,
  ): Promise<AccountingTaxCodeEntity> {
    switch (taxMode) {
      case TaxMode.EU_REVERSE_CHARGE:
        return await this.requireTaxCode(manager, chartId, C.OUT_EU_REVERSE_CHARGE);
      case TaxMode.EU_B2C_OSS:
      case TaxMode.NON_EU_ISSUER_EU_B2C:
        return await this.requireTaxCode(manager, chartId, C.OUT_OSS);
      case TaxMode.THIRD_COUNTRY_B2B_NO_VAT:
      case TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT:
        return await this.requireTaxCode(manager, chartId, C.OUT_EXPORT_SERVICES);
      case TaxMode.NON_EU_ISSUER_EU_B2B:
        if (rate === 0) {
          return await this.requireTaxCode(manager, chartId, C.OUT_NON_TAXABLE);
        }

        break;
      default:
        break;
    }

    if (rate === 0) {
      return (
        (await this.charts.findTaxCode(chartId, C.OUT_ZERO, manager)) ??
        (await this.requireTaxCode(manager, chartId, C.OUT_EXPORT_SERVICES))
      );
    }

    return await this.taxCodeByRate(
      manager,
      chartId,
      rate,
      [TaxCodeKind.OUTPUT],
      [C.OUT_STANDARD, C.OUT_REDUCED, C.OUT_REDUCED_2],
    );
  }

  private async inputTaxCode(manager: EntityManager, chartId: string, rate: number): Promise<AccountingTaxCodeEntity> {
    if (rate === 0) {
      return await this.requireTaxCode(manager, chartId, C.IN_NONE);
    }

    return await this.taxCodeByRate(manager, chartId, rate, [TaxCodeKind.INPUT], [C.IN_STANDARD, C.IN_REDUCED]);
  }

  private async taxCodeByRate(
    manager: EntityManager,
    chartId: string,
    rate: number,
    kinds: TaxCodeKind[],
    preferred: string[],
  ): Promise<AccountingTaxCodeEntity> {
    const codes = (await this.charts.listTaxCodes(chartId, manager)).filter(
      (c) => c.isActive && kinds.includes(c.kind) && !c.oss,
    );
    const matches = codes.filter((c) => c.rate != null && Math.abs(Number(c.rate) - rate) < 0.001);
    const chosen = matches.sort((a, b) => {
      const ia = preferred.indexOf(a.code);
      const ib = preferred.indexOf(b.code);

      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })[0];

    if (!chosen) {
      throw new Error(`No active ${kinds.join('/')} tax code with rate ${rate} % in the chart; add one`);
    }

    return chosen;
  }

  private async requireTaxCode(
    manager: EntityManager,
    chartId: string,
    code: string,
  ): Promise<AccountingTaxCodeEntity> {
    const taxCode = await this.charts.findTaxCode(chartId, code, manager);

    if (!taxCode || !taxCode.isActive) {
      throw new Error(`Tax code ${code} is missing or inactive in the chart of accounts`);
    }

    return taxCode;
  }

  /** Revenue account: the automatic account of the tax code, else the role mapped to the canonical code. */
  private async revenueAccountFor(
    manager: EntityManager,
    chartId: string,
    taxCode: AccountingTaxCodeEntity,
  ): Promise<string> {
    const automatic = await manager.getRepository(AccountingAccountEntity).findOne({
      where: { chartId, defaultTaxCodeId: taxCode.id, isActive: true },
      order: { number: 'ASC' },
    });

    if (automatic && ['revenue'].includes(automatic.type)) {
      return automatic.id;
    }

    return await this.role(manager, chartId, REVENUE_ROLE_BY_TAX_CODE[taxCode.code] ?? R.REVENUE_STANDARD);
  }

  private supplierReverseChargeCode(invoice: SupplierInvoiceEntity): string | null {
    // Supplier invoices without VAT from foreign entrepreneurs: the recipient owes the VAT (§ 13b / Art. 196 VAT Directive).
    if (Number(invoice.taxTotal) !== 0) {
      return null;
    }

    switch (invoice.taxMode) {
      case TaxMode.EU_REVERSE_CHARGE:
        return C.RC_EU_SERVICES;
      case TaxMode.THIRD_COUNTRY_B2B_NO_VAT:
      case TaxMode.NON_EU_ISSUER_EU_B2B:
        return C.RC_THIRD_COUNTRY;
      default:
        return null;
    }
  }

  private async getSupplier(id: string, manager: EntityManager): Promise<SupplierRecord> {
    const supplier = await this.suppliers.findInAnyTenant(id, manager);

    if (!supplier) throw new Error(`The supplier ${id} of a document is missing`);

    return supplier;
  }

  private async supplierExpenseAccount(
    manager: EntityManager,
    chartId: string,
    supplier: SupplierRecord,
    reverseCharge: string | null,
  ): Promise<string> {
    const configured = supplier.defaultExpenseAccountNumber
      ? await this.charts.findAccountByNumber(chartId, supplier.defaultExpenseAccountNumber, manager)
      : null;

    if (configured?.isActive) {
      return configured.id;
    }

    if (reverseCharge === C.RC_EU_SERVICES) {
      return await this.role(manager, chartId, R.EXPENSE_REVERSE_CHARGE_EU);
    }

    if (reverseCharge === C.RC_THIRD_COUNTRY) {
      return await this.role(manager, chartId, R.EXPENSE_REVERSE_CHARGE_THIRD_COUNTRY);
    }

    return await this.role(manager, chartId, R.EXPENSE_DEFAULT);
  }

  /**
   * Capitalized lines go to the asset account chosen by the register classification (GWG / pool / fixed asset);
   * lines of stock articles go to inventory (perpetual valuation).
   */
  private async capitalizedAccount(
    manager: EntityManager,
    chartId: string,
    invoice: SupplierInvoiceEntity,
    line: SupplierInvoiceLineItemEntity,
    net: number,
    date: string,
    tenantId: string | null,
  ): Promise<string | null> {
    if (line.capitalizeAsAsset) {
      const existing = (await this.assets.findBySupplierLines([line.id]))[0];
      const asset =
        existing ??
        (await this.assets.create(
          {
            name: line.description || this.text('booking.assetFrom', { number: invoice.invoiceNumber ?? invoice.id }),
            acquisitionDate: date,
            acquisitionCost: net,
            usefulLifeMonths: line.assetUsefulLifeMonths ?? undefined,
            tenantId,
            supplierInvoiceId: invoice.id,
            supplierInvoiceLineId: line.id,
          },
          manager,
        ));
      const account = await this.charts.findAccountByNumber(chartId, asset.assetAccountNumber, manager);

      if (!account) {
        throw new Error(`Asset account ${asset.assetAccountNumber} is missing in the chart of accounts`);
      }

      return account.id;
    }

    if (line.inventoryArticleId) {
      return await this.role(manager, chartId, R.INVENTORY);
    }

    return null;
  }

  private async lineAccount(
    manager: EntityManager,
    chartId: string,
    line: SupplierInvoiceLineItemEntity,
  ): Promise<string | null> {
    if (!line.ledgerAccountNumber) {
      return null;
    }

    const account = await this.charts.findAccountByNumber(chartId, line.ledgerAccountNumber, manager);

    if (!account || !account.isActive) {
      throw new Error(`Line account ${line.ledgerAccountNumber} does not exist in the chart of accounts`);
    }

    return account.id;
  }

  /** Cash / clearing account of a payment: bank line's account, processor clearing, or the bank role. */
  private async cashAccountFor(
    manager: EntityManager,
    chartId: string,
    settlement: DocumentSettlementEntity,
  ): Promise<string> {
    if (settlement.bankTransactionId) {
      const rows: Array<{ ledger_account_number: string | null }> = await manager.query(
        `SELECT fa.ledger_account_number FROM billing_accounting_bank_transactions bt
         JOIN billing_accounting_financial_accounts fa ON fa.id = bt.financial_account_id
         WHERE bt.id = $1`,
        [settlement.bankTransactionId],
      );
      const number = rows[0]?.ledger_account_number;

      if (number) {
        const account = await this.charts.findAccountByNumber(chartId, number, manager);

        if (account?.isActive) {
          return account.id;
        }
      }
    }

    if (
      settlement.source === SettlementSource.PROCESSOR_WEBHOOK ||
      settlement.source === SettlementSource.AUTO_CHARGE ||
      settlement.source === SettlementSource.PROCESSOR_SYNC ||
      settlement.processor
    ) {
      return await this.role(manager, chartId, R.PROCESSOR_CLEARING);
    }

    return await this.role(manager, chartId, R.BANK);
  }

  private async fxFor(currency: string, date: string, manager: EntityManager): Promise<DocumentFxConversion> {
    const conversion = await this.fx.convert(1, currency, date, manager);
    const rate = conversion.rate;
    const fn = ((amount: number) =>
      rate === 1 ? amount : Math.round((amount / rate) * 100) / 100) as DocumentFxConversion;

    fn.rate = rate;
    fn.currency = currency.toUpperCase();
    fn.foreign = fn.currency !== this.config.getConfig().functionalCurrency.toUpperCase();

    return fn;
  }

  /** Books exchange differences of a settlement (cash at today's rate vs. open item at the invoice rate). */
  private async addFxDifference(
    manager: EntityManager,
    chartId: string,
    builder: EntryBuilder,
    tenantId: string | null,
  ): Promise<void> {
    const diff = builder.imbalanceCents();

    if (diff === 0) {
      return;
    }

    // Debits exceed credits → the difference is income; otherwise an expense.
    const account = await this.role(manager, chartId, diff > 0 ? R.FX_GAIN : R.FX_LOSS);

    builder.add(account, -fromCents(diff), { tenantId });
  }

  /** Puts rounding differences (≤ 0.05 per entry, from FX conversion of single lines) on the rounding account. */
  private async balance(manager: EntityManager, chartId: string, builder: EntryBuilder): Promise<JournalLineInput[]> {
    const diff = builder.imbalanceCents();

    if (diff !== 0) {
      if (Math.abs(diff) > 5) {
        throw new Error(`Booking is unbalanced by ${fromCents(diff)} (document totals do not match its lines)`);
      }

      builder.add(await this.role(manager, chartId, R.ROUNDING), -fromCents(diff));
    }

    return builder.lines;
  }

  /** Used by the catch-up job: whether an automatic entry exists. */
  async hasEntry(sourceType: JournalSourceType, sourceId: string, event: string): Promise<boolean> {
    return Boolean(await this.journal.findByKey(AccountingJournalService.automaticKey(sourceType, sourceId, event)));
  }

  async entryFor(
    sourceType: JournalSourceType,
    sourceId: string,
    event: string,
  ): Promise<AccountingJournalEntryEntity | null> {
    return await this.journal.findByKey(AccountingJournalService.automaticKey(sourceType, sourceId, event));
  }

  /** Runs a posting outside an existing transaction (catch-up, retries). */
  async runStandalone(fn: (manager: EntityManager) => Promise<void>): Promise<void> {
    await this.dataSource.transaction(fn);
  }
}

interface PostingIssueRow {
  id: string;
  source_type: string;
  source_id: string;
  source_event: string;
  tenant_id: string | null;
  attempts: number | string;
  resolved_at: Date | string | null;
  inserted?: boolean;
}

/** Rows of a raw `… RETURNING` query: pg hands back `[rows, count]` for UPDATE and plain rows for INSERT. */
function issueRows(result: unknown): PostingIssueRow[] {
  if (!Array.isArray(result)) {
    return [];
  }

  const rows = result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number' ? result[0] : result;

  return (rows as unknown[]).filter(
    (row): row is PostingIssueRow => typeof row === 'object' && row !== null && 'id' in row,
  );
}
