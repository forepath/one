import { PassThrough } from 'stream';

import { FILES_API, type FilesApi } from '@decabill/files-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { DEFAULT_TENANT, runWithTenantId } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ZipArchive } from 'archiver';
import { type EntityManager } from 'typeorm';

import { JournalLinkType } from '../accounting/constants/accounting.constants';
import { AccountingDatevLedgerService } from '../accounting/exports/accounting-datev-ledger.service';
import { AccountingChartService } from '../accounting/services/accounting-chart.service';
import { AccountingConfigService } from '../accounting/services/accounting-config.service';
import { DatevExportScope, DatevExportStatus } from '../constants/datev-export.constants';
import type { DatevExportEntity } from '../entities/datev-export.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { AccountingEventsService } from '../notifications/accounting/accounting-events.service';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { DatevExportRepository } from '../repositories/datev-export.repository';
import { InvoiceCreditDocumentsRepository } from '../repositories/invoice-credit-documents.repository';
import { InvoiceVoidDocumentsRepository } from '../repositories/invoice-void-documents.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { SupplierInvoicesRepository } from '../repositories/supplier-invoices.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { recordDatevExport } from '../utils/billing-metrics.utils';
import { buildDatevExportFileName, buildDatevStorageKey, formatDatevHeaderDate } from '../utils/datev-format.util';

import { DatevBookingMapperService, type DatevRowCurrency } from './datev-booking-mapper.service';
import { DatevCreditorAccountService } from './datev-creditor-account.service';
import { DatevCreditorMapperService } from './datev-creditor-mapper.service';
import { DatevDebtorAccountService } from './datev-debtor-account.service';
import { DatevDebtorMapperService } from './datev-debtor-mapper.service';
import { DatevDocumentArchiveService } from './datev-document-archive.service';
import type { DatevTenantExportConfig } from './datev-export-config.service';
import { DatevExportConfigService } from './datev-export-config.service';
import { DatevExtfCsvService } from './datev-extf-csv.service';
import { InvoicePdfService } from './invoice-pdf.service';

export interface DatevExportRunParams {
  scope: DatevExportScope;
  tenantId: string;
  year: number;
  month: number;
  periodStart: Date;
  periodEnd: Date;
  triggeredBy: string;
  force?: boolean;
}

export interface DatevZipEntry {
  name: string;
  content: Buffer;
}

interface TaggedInvoice {
  invoice: InvoiceEntity;
  tenantId: string;
  isVoid: boolean;
}

interface TaggedSupplierInvoice {
  invoice: import('../entities/supplier-invoice.entity').SupplierInvoiceEntity;
  tenantId: string;
  isVoid: boolean;
}

interface TaggedCreditDocument {
  credit: import('../entities/invoice-credit-document.entity').InvoiceCreditDocumentEntity;
  tenantId: string;
}

@Injectable()
export class DatevExportService {
  private readonly logger = new Logger(DatevExportService.name);

  constructor(
    private readonly configService: DatevExportConfigService,
    @Inject(TENANTS) private readonly billingTenantService: TenantsApi,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly supplierInvoicesRepository: SupplierInvoicesRepository,
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    private readonly voidDocumentsRepository: InvoiceVoidDocumentsRepository,
    private readonly creditDocumentsRepository: InvoiceCreditDocumentsRepository,
    private readonly invoicePdfService: InvoicePdfService,
    private readonly exportRepository: DatevExportRepository,
    private readonly fileStorage: FileStorageService,
    private readonly bookingMapper: DatevBookingMapperService,
    private readonly debtorMapper: DatevDebtorMapperService,
    private readonly debtorAccountService: DatevDebtorAccountService,
    private readonly creditorAccountService: DatevCreditorAccountService,
    private readonly creditorMapper: DatevCreditorMapperService,
    private readonly extfCsvService: DatevExtfCsvService,
    private readonly documentArchiveService: DatevDocumentArchiveService,
    private readonly billingNotificationPublisher: AccountingEventsService,
    @Inject(FILES_API) private readonly storedFileRegistry: FilesApi,
    @Optional() private readonly ledgerDatev?: AccountingDatevLedgerService,
    @Optional() private readonly accountingConfig?: AccountingConfigService,
    @Optional() private readonly accountingCharts?: AccountingChartService,
    @Optional() @Inject(EXCHANGE_RATES) private readonly fx?: ExchangeRatesApi<EntityManager>,
  ) {}

  async runExport(params: DatevExportRunParams): Promise<DatevExportEntity> {
    if (!this.configService.isEnabled()) {
      throw new Error('DATEV export is disabled');
    }

    const storageOwnerTenantId = params.scope === DatevExportScope.UNIFIED ? DEFAULT_TENANT : params.tenantId;
    const existing = await this.exportRepository.findByPeriod(
      params.scope,
      storageOwnerTenantId,
      params.year,
      params.month,
    );

    if (existing?.status === DatevExportStatus.COMPLETED && !params.force) {
      return existing;
    }

    const exportRecord =
      existing ??
      (await this.exportRepository.create({
        scope: params.scope,
        tenantId: storageOwnerTenantId,
        periodYear: params.year,
        periodMonth: params.month,
        status: DatevExportStatus.PENDING,
        triggeredBy: params.triggeredBy,
      }));

    await this.exportRepository.update(exportRecord.id, {
      status: DatevExportStatus.RUNNING,
      startedAt: new Date(),
      errorMessage: undefined,
    });

    this.billingNotificationPublisher.publishDatevExport('datev_export.started', {
      ...exportRecord,
      status: DatevExportStatus.RUNNING,
      startedAt: new Date(),
    });

    try {
      const result = await this.buildExportBundle(params);
      const fileName = buildDatevExportFileName(params.scope, params.year, params.month);
      const storageKey = buildDatevStorageKey(params.scope, storageOwnerTenantId, params.year, params.month, fileName);
      const zipBuffer = await this.createZipBuffer(result.zipEntries);

      await this.fileStorage.writeDatevExportFile(storageKey, zipBuffer);
      await this.storedFileRegistry.registerFromBuffer({
        tenantId: storageOwnerTenantId,
        scope: FileStorageScope.datevExports,
        storageKey,
        content: zipBuffer,
      });

      const updated = await this.exportRepository.update(exportRecord.id, {
        status: DatevExportStatus.COMPLETED,
        storageKey,
        fileName,
        bookingCount: result.bookingCount,
        invoiceCount: result.invoiceCount,
        debtorCount: result.debtorCount,
        includedTenantIds: result.includedTenantIds,
        completedAt: new Date(),
      });
      const completed = updated ?? exportRecord;

      this.billingNotificationPublisher.publishDatevExport('datev_export.completed', completed);
      recordDatevExport('completed', params.scope);

      return completed;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'DATEV export failed';

      this.logger.error(`DATEV export failed for ${params.scope} ${params.year}-${params.month}: ${message}`);

      const failed = await this.exportRepository.update(exportRecord.id, {
        status: DatevExportStatus.FAILED,
        errorMessage: message,
        completedAt: new Date(),
      });
      const failedRecord = failed ?? exportRecord;

      this.billingNotificationPublisher.publishDatevExport('datev_export.failed', {
        ...failedRecord,
        status: DatevExportStatus.FAILED,
        errorMessage: message,
      });
      recordDatevExport('failed', params.scope);

      return failedRecord;
    }
  }

  private async buildExportBundle(params: DatevExportRunParams): Promise<{
    zipEntries: DatevZipEntry[];
    bookingCount: number;
    invoiceCount: number;
    debtorCount: number;
    includedTenantIds: string[];
  }> {
    if (params.scope === DatevExportScope.TENANT) {
      return await runWithTenantId(params.tenantId, () => this.buildTenantBundle(params));
    }

    return await this.buildUnifiedBundle(params);
  }

  private async buildTenantBundle(params: DatevExportRunParams): Promise<{
    zipEntries: DatevZipEntry[];
    bookingCount: number;
    invoiceCount: number;
    debtorCount: number;
    includedTenantIds: string[];
  }> {
    const config = this.configService.resolveForTenant(params.tenantId);

    if (!config) {
      throw new Error(`DATEV configuration incomplete for tenant ${params.tenantId}`);
    }

    const issued = await this.invoicesRepository.findIssuedInPeriod(params.periodStart, params.periodEnd);
    const voided = await this.invoicesRepository.findVoidedInPeriod(params.periodStart, params.periodEnd);
    const credits = await this.creditDocumentsRepository.findWithdrawnInPeriod(params.periodStart, params.periodEnd);
    const supplierIssued = await this.supplierInvoicesRepository.findIssuedInPeriod(
      params.periodStart,
      params.periodEnd,
    );
    const supplierVoided = await this.supplierInvoicesRepository.findVoidedInPeriod(
      params.periodStart,
      params.periodEnd,
    );

    return await this.composeBundle({
      scope: DatevExportScope.TENANT,
      tenantId: params.tenantId,
      config,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      taggedInvoices: [
        ...issued.map((invoice) => ({ invoice, tenantId: params.tenantId, isVoid: false as const })),
        ...voided.map((invoice) => ({ invoice, tenantId: params.tenantId, isVoid: true as const })),
      ],
      taggedSupplierInvoices: [
        ...supplierIssued.map((invoice) => ({ invoice, tenantId: params.tenantId, isVoid: false as const })),
        ...supplierVoided.map((invoice) => ({ invoice, tenantId: params.tenantId, isVoid: true as const })),
      ],
      taggedCredits: credits.map((credit) => ({ credit, tenantId: params.tenantId })),
      includedTenantIds: [params.tenantId],
    });
  }

  private async buildUnifiedBundle(params: DatevExportRunParams): Promise<{
    zipEntries: DatevZipEntry[];
    bookingCount: number;
    invoiceCount: number;
    debtorCount: number;
    includedTenantIds: string[];
  }> {
    const config = this.configService.resolveUnified() ?? this.configService.resolveForTenant(DEFAULT_TENANT);

    if (!config) {
      throw new Error('DATEV unified export configuration is incomplete');
    }

    const tenantIds = [...this.billingTenantService.getConfiguredTenants()];
    const taggedInvoices: TaggedInvoice[] = [];
    const taggedSupplierInvoices: TaggedSupplierInvoice[] = [];
    const taggedCredits: TaggedCreditDocument[] = [];

    for (const tenantId of tenantIds) {
      await runWithTenantId(tenantId, async () => {
        const issuedBatch = await this.invoicesRepository.findIssuedInPeriod(params.periodStart, params.periodEnd);
        const voidedBatch = await this.invoicesRepository.findVoidedInPeriod(params.periodStart, params.periodEnd);
        const supplierIssuedBatch = await this.supplierInvoicesRepository.findIssuedInPeriod(
          params.periodStart,
          params.periodEnd,
        );
        const supplierVoidedBatch = await this.supplierInvoicesRepository.findVoidedInPeriod(
          params.periodStart,
          params.periodEnd,
        );
        const creditsBatch = await this.creditDocumentsRepository.findWithdrawnInPeriod(
          params.periodStart,
          params.periodEnd,
        );

        for (const invoice of issuedBatch) {
          taggedInvoices.push({ invoice, tenantId, isVoid: false });
        }

        for (const invoice of voidedBatch) {
          taggedInvoices.push({ invoice, tenantId, isVoid: true });
        }

        for (const invoice of supplierIssuedBatch) {
          taggedSupplierInvoices.push({ invoice, tenantId, isVoid: false });
        }

        for (const invoice of supplierVoidedBatch) {
          taggedSupplierInvoices.push({ invoice, tenantId, isVoid: true });
        }

        for (const credit of creditsBatch) {
          taggedCredits.push({ credit, tenantId });
        }
      });
    }

    return await this.composeBundle({
      scope: DatevExportScope.UNIFIED,
      tenantId: DEFAULT_TENANT,
      config,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      taggedInvoices,
      taggedSupplierInvoices,
      taggedCredits,
      includedTenantIds: tenantIds,
    });
  }

  private async composeBundle(input: {
    scope: DatevExportScope;
    tenantId: string;
    config: DatevTenantExportConfig;
    periodStart: Date;
    periodEnd: Date;
    taggedInvoices: TaggedInvoice[];
    taggedSupplierInvoices?: TaggedSupplierInvoice[];
    taggedCredits: TaggedCreditDocument[];
    includedTenantIds: string[];
  }): Promise<{
    zipEntries: DatevZipEntry[];
    bookingCount: number;
    invoiceCount: number;
    debtorCount: number;
    includedTenantIds: string[];
  }> {
    const bookingRows: string[][] = [];
    // Document date per legacy booking row: in ledger mode rows of documents before the accounting start stay.
    const legacyRowDates = new Map<string[], Date>();
    // Legacy rows of foreign-currency documents without an exchange rate (fail the export if any is exported).
    const missingRateRows = new Map<string[], string>();
    const batchCurrency = this.batchCurrency();
    let pendingMissingRate: string | null = null;
    const pushLegacy = (date: Date, row: string[]): void => {
      legacyRowDates.set(row, date);
      bookingRows.push(row);

      if (pendingMissingRate) {
        missingRateRows.set(row, pendingMissingRate);
      }
    };
    /** Currency fields of a document's rows (rate at `rateDate`); remembers a missing rate for the rows that follow. */
    const currencyFor = async (
      currency: string | null | undefined,
      rateDate: Date | string | null | undefined,
      documentNumber: string,
    ): Promise<DatevRowCurrency> => {
      const resolved = await this.legacyRowCurrency(currency, rateDate, batchCurrency);

      pendingMissingRate = resolved.missing ? `${documentNumber} (${resolved.missing})` : null;

      return resolved.fields;
    };
    const debtorRows: string[][] = [];
    const creditorRows: string[][] = [];
    const debtorNumbers = new Map<string, number>();
    const creditorNumbers = new Map<string, number>();
    const zipEntries: DatevZipEntry[] = [];
    const documentEntries: { relativePath: string; invoiceNumber: string; documentDate: Date }[] = [];
    const invoiceIds = new Set<string>();
    const missingProfileInvoiceIds: string[] = [];
    const missingSupplierProfileIds: string[] = [];
    /** Receipt path per journal source (`invoice:{id}:issued` …) for ledger-based Beleglinks. */
    const documentPaths = new Map<string, string>();

    for (const tagged of input.taggedInvoices) {
      const { invoice, tenantId: invoiceTenantId, isVoid } = tagged;

      await runWithTenantId(invoiceTenantId, async () => {
        const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);

        if (!profile) {
          missingProfileInvoiceIds.push(invoice.id);
          this.logger.warn(`Skipping invoice ${invoice.id} — customer profile missing`);

          return;
        }

        const tenantConfig =
          input.scope === DatevExportScope.UNIFIED
            ? (this.configService.resolveForTenant(invoiceTenantId, { consolidated: true }) ?? input.config)
            : input.config;
        const debtorKey = `${invoiceTenantId}:${invoice.userId}`;
        let debtorNumber = debtorNumbers.get(debtorKey);

        if (debtorNumber == null) {
          debtorNumber = await this.debtorAccountService.resolveDebtorNumber(
            invoiceTenantId,
            invoice.userId,
            tenantConfig,
          );
          debtorNumbers.set(debtorKey, debtorNumber);
          debtorRows.push(this.debtorMapper.mapDebtorRow(profile, debtorNumber));
        }

        const pdfFileName = isVoid
          ? `${invoice.invoiceNumber ?? invoice.id}-void.pdf`
          : `${invoice.invoiceNumber ?? invoice.id}.pdf`;
        const relativePath = this.documentArchiveService.buildDocumentRelativePath(
          input.scope,
          invoiceTenantId,
          pdfFileName,
        );
        // One archive entry per document; rows link it only when the PDF exists (no dangling BEDI links).
        const pdfBuffer = tenantConfig.includeDocuments
          ? isVoid
            ? await this.readVoidPdf(invoice)
            : await this.documentArchiveService.readInvoicePdf(invoice)
          : null;
        const documentLink = pdfBuffer ? this.documentArchiveService.buildBeleglink(relativePath) : undefined;

        if (pdfBuffer) {
          documentPaths.set(`invoice:${invoice.id}:${isVoid ? 'voided' : 'issued'}`, relativePath);
          zipEntries.push({ name: relativePath, content: pdfBuffer });
          documentEntries.push({
            relativePath,
            invoiceNumber: invoice.invoiceNumber ?? invoice.id,
            documentDate: isVoid ? (invoice.voidedAt ?? new Date()) : (invoice.issuedAt ?? invoice.createdAt),
          });
        }

        // Issue date rate for the invoice and its cancellation (the void reverses the invoice at its own rate).
        const rowCurrency = await currencyFor(
          invoice.currency,
          invoice.issuedAt ?? invoice.createdAt,
          invoice.invoiceNumber ?? invoice.id,
        );

        for (const line of invoice.lineItems ?? []) {
          if (isVoid) {
            pushLegacy(
              invoice.voidedAt ?? new Date(),
              this.bookingMapper.mapVoidedLineItem({
                line,
                invoice,
                debtorAccount: debtorNumber,
                config: tenantConfig,
                scope: input.scope,
                tenantSlug: input.scope === DatevExportScope.UNIFIED ? invoiceTenantId : undefined,
                voidedAt: invoice.voidedAt ?? new Date(),
                documentLink,
                ...rowCurrency,
              }),
            );
          } else {
            pushLegacy(
              invoice.issuedAt ?? invoice.createdAt,
              this.bookingMapper.mapIssuedLineItem({
                line,
                invoice,
                debtorAccount: debtorNumber,
                config: tenantConfig,
                scope: input.scope,
                tenantSlug: input.scope === DatevExportScope.UNIFIED ? invoiceTenantId : undefined,
                documentLink,
                ...rowCurrency,
              }),
            );
          }
        }

        invoiceIds.add(invoice.id);
      });
    }

    for (const tagged of input.taggedSupplierInvoices ?? []) {
      const { invoice, tenantId: invoiceTenantId, isVoid } = tagged;

      await runWithTenantId(invoiceTenantId, async () => {
        const profile = invoice.supplier ?? (await this.supplierProfilesRepository.findByIdOrThrow(invoice.supplierId));
        const tenantConfig =
          input.scope === DatevExportScope.UNIFIED
            ? (this.configService.resolveForTenant(invoiceTenantId, { consolidated: true }) ?? input.config)
            : input.config;
        const creditorKey = `${invoiceTenantId}:${invoice.supplierId}`;
        let creditorNumber = creditorNumbers.get(creditorKey);

        if (creditorNumber == null) {
          creditorNumber = await this.creditorAccountService.resolveCreditorNumber(
            invoiceTenantId,
            invoice.supplierId,
            tenantConfig,
          );
          creditorNumbers.set(creditorKey, creditorNumber);
          creditorRows.push(this.creditorMapper.mapCreditorRow(profile, creditorNumber));
        }

        // Uploaded e-invoices may be XML: the archive keeps the stored document's extension.
        const documentExtension = invoice.documentStorageKey?.toLowerCase().endsWith('.xml') ? 'xml' : 'pdf';
        const pdfFileName = isVoid
          ? `${invoice.invoiceNumber ?? invoice.id}-void.${documentExtension}`
          : `${invoice.invoiceNumber ?? invoice.id}.${documentExtension}`;
        const relativePath = this.documentArchiveService.buildDocumentRelativePath(
          input.scope,
          invoiceTenantId,
          pdfFileName,
        );
        const pdfBuffer = tenantConfig.includeDocuments
          ? await this.documentArchiveService.readSupplierInvoicePdf(invoice)
          : null;
        const documentLink = pdfBuffer ? this.documentArchiveService.buildBeleglink(relativePath) : undefined;

        if (pdfBuffer) {
          documentPaths.set(`supplier_invoice:${invoice.id}:${isVoid ? 'voided' : 'issued'}`, relativePath);
          zipEntries.push({ name: relativePath, content: pdfBuffer });
          documentEntries.push({
            relativePath,
            invoiceNumber: invoice.invoiceNumber ?? invoice.id,
            documentDate: isVoid
              ? (invoice.voidedAt ?? new Date())
              : invoice.issueDate
                ? new Date(invoice.issueDate)
                : (invoice.issuedAt ?? invoice.createdAt),
          });
        }

        const rowCurrency = await currencyFor(
          invoice.currency,
          invoice.issueDate ?? invoice.issuedAt ?? invoice.createdAt,
          invoice.invoiceNumber ?? invoice.id,
        );

        for (const line of invoice.lineItems ?? []) {
          if (isVoid) {
            pushLegacy(
              invoice.voidedAt ?? new Date(),
              this.bookingMapper.mapVoidedSupplierLineItem({
                line,
                invoice,
                creditorAccount: creditorNumber,
                config: tenantConfig,
                scope: input.scope,
                tenantSlug: input.scope === DatevExportScope.UNIFIED ? invoiceTenantId : undefined,
                voidedAt: invoice.voidedAt ?? new Date(),
                documentLink,
                ...rowCurrency,
              }),
            );
          } else {
            pushLegacy(
              invoice.issueDate
                ? new Date(`${String(invoice.issueDate).slice(0, 10)}T12:00:00Z`)
                : (invoice.issuedAt ?? invoice.createdAt),
              this.bookingMapper.mapIssuedSupplierLineItem({
                line,
                invoice,
                creditorAccount: creditorNumber,
                config: tenantConfig,
                scope: input.scope,
                tenantSlug: input.scope === DatevExportScope.UNIFIED ? invoiceTenantId : undefined,
                documentLink,
                ...rowCurrency,
              }),
            );
          }
        }

        invoiceIds.add(invoice.id);
      });
    }

    for (const tagged of input.taggedCredits) {
      const { credit, tenantId: creditTenantId } = tagged;
      const invoice = credit.invoice;

      if (!invoice) {
        continue;
      }

      await runWithTenantId(creditTenantId, async () => {
        const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);

        if (!profile) {
          missingProfileInvoiceIds.push(invoice.id);
          this.logger.warn(`Skipping partial credit ${credit.id} — customer profile missing`);

          return;
        }

        const tenantConfig =
          input.scope === DatevExportScope.UNIFIED
            ? (this.configService.resolveForTenant(creditTenantId, { consolidated: true }) ?? input.config)
            : input.config;
        const debtorKey = `${creditTenantId}:${invoice.userId}`;
        let debtorNumber = debtorNumbers.get(debtorKey);

        if (debtorNumber == null) {
          debtorNumber = await this.debtorAccountService.resolveDebtorNumber(
            creditTenantId,
            invoice.userId,
            tenantConfig,
          );
          debtorNumbers.set(debtorKey, debtorNumber);
          debtorRows.push(this.debtorMapper.mapDebtorRow(profile, debtorNumber));
        }

        const pdfFileName = `${credit.documentNumber}.pdf`;
        const relativePath = this.documentArchiveService.buildDocumentRelativePath(
          input.scope,
          creditTenantId,
          pdfFileName,
        );
        let creditPdf: Buffer | null = null;

        if (tenantConfig.includeDocuments) {
          try {
            creditPdf = await this.invoicePdfService.readPdf(credit.pdfStorageKey);
          } catch (error) {
            this.logger.warn(
              `Skipping partial credit PDF ${credit.documentNumber}: ${error instanceof Error ? error.message : 'read failed'}`,
            );
          }
        }

        if (creditPdf) {
          documentPaths.set(`credit_document:${credit.id}:created`, relativePath);
          zipEntries.push({ name: relativePath, content: creditPdf });
          documentEntries.push({
            relativePath,
            invoiceNumber: credit.documentNumber,
            documentDate: credit.withdrawnAt,
          });
        }

        const documentLink = creditPdf ? this.documentArchiveService.buildBeleglink(relativePath) : undefined;
        // A partial credit reverses part of the invoice at the invoice's issue date rate.
        const rowCurrency = await currencyFor(
          invoice.currency,
          invoice.issuedAt ?? invoice.createdAt,
          credit.documentNumber,
        );

        pushLegacy(
          credit.withdrawnAt,
          this.bookingMapper.mapPartialCreditDocument({
            credit,
            invoice,
            debtorAccount: debtorNumber,
            config: tenantConfig,
            scope: input.scope,
            tenantSlug: input.scope === DatevExportScope.UNIFIED ? creditTenantId : undefined,
            documentLink,
            ...rowCurrency,
          }),
        );
        pendingMissingRate = null;
      });
    }

    if (missingProfileInvoiceIds.length > 0) {
      throw new Error(`Customer profile missing for invoice(s): ${missingProfileInvoiceIds.join(', ')}`);
    }

    if (missingSupplierProfileIds.length > 0) {
      throw new Error(`Supplier profile missing for invoice(s): ${missingSupplierProfileIds.join(', ')}`);
    }

    let locked = false;
    let accountLabels: Array<[string, string]> = [];

    if (this.ledgerDatev?.isActive()) {
      // Accounting enabled: the journal is the single source of all bookings (documents, payments, fees, COGS,
      // depreciation, manual and opening entries). The loops above still provide PDFs and master data.
      const archived = new Set(zipEntries.map((e) => e.name));
      const ledger = await this.ledgerDatev.buildRows({
        tenantId: input.scope === DatevExportScope.UNIFIED ? null : input.tenantId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        includeBankPostings: input.config.includeBankPostings,
        unified: input.scope === DatevExportScope.UNIFIED,
        resolveDebtor: async (tenantId, userId) => {
          const key = `${tenantId}:${userId}`;
          const known = debtorNumbers.get(key);

          if (known != null) {
            return known;
          }

          return await runWithTenantId(tenantId, async () => {
            const tenantConfig =
              this.configService.resolveForTenant(tenantId, {
                consolidated: input.scope === DatevExportScope.UNIFIED,
              }) ?? input.config;
            const number = await this.debtorAccountService.resolveDebtorNumber(tenantId, userId, tenantConfig);
            const profile = await this.customerProfilesRepository.findByUserId(userId);

            debtorNumbers.set(key, number);

            if (profile) {
              debtorRows.push(this.debtorMapper.mapDebtorRow(profile, number));
            }

            return number;
          });
        },
        resolveCreditor: async (tenantId, supplierId) => {
          const key = `${tenantId}:${supplierId}`;
          const known = creditorNumbers.get(key);

          if (known != null) {
            return known;
          }

          return await runWithTenantId(tenantId, async () => {
            const tenantConfig =
              this.configService.resolveForTenant(tenantId, {
                consolidated: input.scope === DatevExportScope.UNIFIED,
              }) ?? input.config;
            const number = await this.creditorAccountService.resolveCreditorNumber(tenantId, supplierId, tenantConfig);
            const profile = await this.supplierProfilesRepository.findByIdOrThrow(supplierId);

            creditorNumbers.set(key, number);
            creditorRows.push(this.creditorMapper.mapCreditorRow(profile, number));

            return number;
          });
        },
        documentLink: (entry, links) => {
          if (!input.config.includeDocuments || !entry.sourceId) {
            return undefined;
          }

          const direct = documentPaths.get(`${entry.sourceType}:${entry.sourceId}:${entry.sourceEvent ?? ''}`);
          const settled = links.find(
            (l) => l.linkType === JournalLinkType.INVOICE || l.linkType === JournalLinkType.SUPPLIER_INVOICE,
          );
          const path =
            direct ?? (settled ? documentPaths.get(`${settled.linkType}:${settled.targetId}:issued`) : undefined);

          // Only link documents that are actually in the archive (documents without a stored PDF have none).
          return path && archived.has(path) ? this.documentArchiveService.buildBeleglink(path) : undefined;
        },
      });
      // Documents dated before the bookkeeping start date were never posted to the journal: their bookings still
      // come from the documents, so periods before / around the start export completely.
      const startDate = this.accountingConfig?.getConfig().startDate;
      const preStart = startDate
        ? bookingRows.filter((row) => {
            const date = legacyRowDates.get(row);

            return date != null && toBookingDate(date) < startDate;
          })
        : [];

      bookingRows.splice(0, bookingRows.length, ...preStart, ...ledger.rows);
      locked = ledger.allLocked;
      accountLabels = await this.ledgerAccountLabels(ledger.rows);
    }

    const withoutRate = [...new Set(bookingRows.map((row) => missingRateRows.get(row)).filter(Boolean))];

    if (withoutRate.length > 0) {
      // Never export a foreign-currency amount as if it were in the batch currency.
      throw new Error(
        `No exchange rate (${batchCurrency}) for document(s): ${withoutRate.join(', ')}. Enter a manual rate and run the export again.`,
      );
    }

    const batchLabel = `${input.periodStart.getUTCFullYear()}-${String(input.periodStart.getUTCMonth() + 1).padStart(2, '0')}`;
    const bookingCsv = this.extfCsvService.buildBookingBatchCsv({
      config: input.config,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      batchLabel,
      bookingRows,
      locked,
      currency: batchCurrency,
    });

    zipEntries.unshift({
      name: `EXTF_Buchungsstapel_${formatDatevHeaderDate(input.periodStart)}_${formatDatevHeaderDate(input.periodEnd)}.csv`,
      content: bookingCsv,
    });

    if (debtorRows.length > 0) {
      zipEntries.splice(1, 0, {
        name: `EXTF_Debitoren_${formatDatevHeaderDate(input.periodStart)}_${formatDatevHeaderDate(input.periodEnd)}.csv`,
        content: this.extfCsvService.buildDebtorBatchCsv({
          config: input.config,
          debtorRows,
          periodStart: input.periodStart,
        }),
      });
    }

    if (creditorRows.length > 0) {
      zipEntries.splice(debtorRows.length > 0 ? 2 : 1, 0, {
        name: `EXTF_Kreditoren_${formatDatevHeaderDate(input.periodStart)}_${formatDatevHeaderDate(input.periodEnd)}.csv`,
        content: this.extfCsvService.buildCreditorBatchCsv({
          config: input.config,
          debtorRows: creditorRows,
          periodStart: input.periodStart,
        }),
      });
    }

    if (accountLabels.length > 0) {
      zipEntries.push({
        name: `EXTF_Kontenbeschriftungen_${formatDatevHeaderDate(input.periodStart)}_${formatDatevHeaderDate(input.periodEnd)}.csv`,
        content: this.extfCsvService.buildAccountLabelsCsv({
          config: input.config,
          periodStart: input.periodStart,
          accounts: accountLabels,
        }),
      });
    }

    if (input.config.includeDocuments && documentEntries.length > 0) {
      zipEntries.push({
        name: 'document.xml',
        content: Buffer.from(this.documentArchiveService.buildDocumentXml(documentEntries), 'utf8'),
      });
    }

    return {
      zipEntries,
      bookingCount: bookingRows.length,
      invoiceCount: invoiceIds.size,
      debtorCount: debtorRows.length,
      includedTenantIds: input.includedTenantIds,
    };
  }

  /** Currency of the booking batch: the functional currency with accounting, EUR otherwise. */
  private batchCurrency(): string {
    return (
      (this.accountingConfig?.isEnabled() ? this.accountingConfig.getConfig().functionalCurrency : 'EUR') || 'EUR'
    ).toUpperCase();
  }

  /**
   * Currency fields of the legacy rows of one document: none for documents in the batch currency; otherwise the rate
   * at the document date (latest rate of at most 14 days before it). `missing` describes a missing rate.
   */
  private async legacyRowCurrency(
    currency: string | null | undefined,
    rateDate: Date | string | null | undefined,
    batchCurrency: string,
  ): Promise<{ fields: DatevRowCurrency; missing: string | null }> {
    const cur = (currency || batchCurrency).trim().toUpperCase();

    if (cur === batchCurrency) {
      return { fields: { baseCurrency: batchCurrency }, missing: null };
    }

    const date = toBookingDate(rateDate ?? null);
    const rate = this.fx ? await this.fx.findRate(cur, date, batchCurrency).catch(() => null) : null;

    if (!rate) {
      this.logger.warn(`DATEV export: no ${cur} rate (${batchCurrency}) on or before ${date}`);

      return { fields: { baseCurrency: batchCurrency }, missing: `${cur}, ${date}` };
    }

    return { fields: { baseCurrency: batchCurrency, fx: { currency: cur, rate: rate.rate } }, missing: null };
  }

  /** Labels of the general-ledger accounts used in the rows (custom accounts must exist in DATEV too). */
  private async ledgerAccountLabels(rows: string[][]): Promise<Array<[string, string]>> {
    if (!this.accountingCharts || !this.accountingConfig?.isEnabled()) {
      return [];
    }

    const numbers = new Set<string>();

    for (const row of rows) {
      for (const value of [row[6], row[7]]) {
        // Personal accounts (debtors / creditors) are longer than the general-ledger length.
        if (value && value.length <= 8 && !/^[1-9]\d{4,}$/.test(value)) {
          numbers.add(value);
        }
      }
    }

    const charts = await this.accountingCharts.listCharts();
    const labels = new Map<string, string>();

    for (const chart of charts) {
      for (const account of await this.accountingCharts.listAccounts(chart.id)) {
        if (numbers.has(account.number) && !labels.has(account.number)) {
          labels.set(account.number, account.name);
        }
      }
    }

    return [...labels.entries()].sort(([a], [b]) => a.localeCompare(b));
  }

  private async readVoidPdf(invoice: InvoiceEntity): Promise<Buffer | null> {
    const voidDocument = await this.voidDocumentsRepository.findByInvoiceId(invoice.id);

    if (voidDocument?.pdfStorageKey) {
      return await this.documentArchiveService.readPdfByStorageKey(voidDocument.pdfStorageKey);
    }

    return await this.documentArchiveService.readInvoicePdf(invoice);
  }

  private async createZipBuffer(entries: DatevZipEntry[]): Promise<Buffer> {
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
      archive.on('error', reject);
    });

    archive.pipe(stream);

    for (const entry of entries) {
      archive.append(entry.content, { name: entry.name });
    }

    await archive.finalize();

    return await done;
  }
}
