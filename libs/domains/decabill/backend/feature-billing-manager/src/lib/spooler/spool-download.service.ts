import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';

import type { AccountingExportQueryDto } from '../accounting/dto/accounting.dto';
import { AccountingBankImportService } from '../accounting/services/accounting-bank-import.service';
import { AccountingVatReturnService } from '../accounting/services/accounting-vat-return.service';
import { assertGlobalAccounting, resolveAccountingScope } from '../accounting/utils/accounting-scope.util';
import type { CostCenterBookingsQueryDto } from '../cost-centers/dto/cost-center.dto';
import { resolveCostCenterReadScope } from '../cost-centers/utils/cost-center-scope.util';
import { DocumentDeliveryClaimsService } from '../documents/services/document-delivery-claims.service';
import { OffersRepository } from '../offers/repositories/offers.repository';
import { buildOrderConfirmationNumber } from '../offers/services/offer-pdf-presentation.util';
import { assertOfferAccepted } from '../offers/utils/offer-capabilities.util';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { SupplierInvoicesRepository } from '../repositories/supplier-invoices.repository';
import { DatevExportAdminService } from '../services/datev-export-admin.service';
import { TenantsGlobalViewsConfigService } from '../services/tenants-global-views-config.service';

import type { SpoolJobEntity } from './entities/spool-job.entity';
import { type InvoiceDocumentVariant, STATUTORY_ACCOUNTING_EXPORTS } from './spool-download.constants';
import { SpoolJobKind, SpoolOutputTarget } from './spooler.constants';
import { SpoolerService } from './spooler.service';

const VARIANT_TITLES: Record<InvoiceDocumentVariant, string> = {
  invoice: 'Invoice',
  void: 'Credit note',
  effort_report: 'Effort report',
  einvoice: 'E-invoice',
};

/**
 * Request side of spooled downloads (admin documents and exports): checks access in the request tenant (and the
 * requested tenant scope) right away, then creates the job; the console downloads the file once the job completed.
 * The handlers check everything again when the job runs.
 */
@Injectable()
export class SpoolDownloadService {
  constructor(
    private readonly spooler: SpoolerService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly invoices: InvoicesRepository,
    private readonly offers: OffersRepository,
    private readonly supplierInvoices: SupplierInvoicesRepository,
    private readonly datev: DatevExportAdminService,
    private readonly vatReturns: AccountingVatReturnService,
    private readonly imports: AccountingBankImportService,
    @Optional() private readonly documents?: DocumentDeliveryClaimsService,
  ) {}

  /** Final signed PDF (completed documents) or content PDF (sent documents) of a signable document. */
  async signedDocument(documentId: string, which: 'final' | 'content', userId?: string): Promise<SpoolJobEntity> {
    const document = await this.documents?.findById(documentId);

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    if (!(which === 'final' ? document.finalStorageKey : document.contentStorageKey)) {
      throw new BadRequestException(
        which === 'final' ? 'The document is not completed yet' : 'The document has not been sent yet',
      );
    }

    return await this.create(
      SpoolJobKind.SIGNED_DOCUMENT,
      `${which === 'final' ? 'Signed document' : 'Document'} ${document.number}`,
      { documentId, document: which },
      userId,
    );
  }

  async invoiceDocument(invoiceId: string, variant: InvoiceDocumentVariant, userId?: string): Promise<SpoolJobEntity> {
    const invoice = await this.invoices.findById(invoiceId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    return await this.create(
      SpoolJobKind.INVOICE_DOCUMENT,
      `${VARIANT_TITLES[variant]} ${invoice.invoiceNumber ?? invoiceId}`,
      { invoiceId, variant },
      userId,
    );
  }

  async dunningNotice(noticeId: string, userId?: string): Promise<SpoolJobEntity> {
    return await this.create(SpoolJobKind.DUNNING_NOTICE, 'Dunning notice', { noticeId }, userId);
  }

  async collectionCaseFile(caseId: string, fileKind: 'pdf' | 'json', userId?: string): Promise<SpoolJobEntity> {
    return await this.create(
      SpoolJobKind.COLLECTION_CASE_FILE,
      `Collection case file (${fileKind.toUpperCase()})`,
      { caseId, fileKind },
      userId,
    );
  }

  async offerDocument(offerId: string, userId?: string): Promise<SpoolJobEntity> {
    const offer = await this.offers.findByIdOrThrow(offerId);

    return await this.create(SpoolJobKind.OFFER_DOCUMENT, `Offer ${offer.offerNumber ?? offerId}`, { offerId }, userId);
  }

  /** Order confirmation PDF of an accepted offer (same kind as the offer PDF, `document: confirmation`). */
  async orderConfirmationDocument(offerId: string, userId?: string): Promise<SpoolJobEntity> {
    const offer = await this.offers.findByIdOrThrow(offerId);

    assertOfferAccepted(offer);

    return await this.create(
      SpoolJobKind.OFFER_DOCUMENT,
      `Order confirmation ${offer.confirmationNumber ?? buildOrderConfirmationNumber(offer)}`,
      { offerId, document: 'confirmation' },
      userId,
    );
  }

  async supplierInvoiceDocument(supplierInvoiceId: string, userId?: string): Promise<SpoolJobEntity> {
    const invoice = await this.supplierInvoices.findByIdOrThrow(supplierInvoiceId);

    return await this.create(
      SpoolJobKind.SUPPLIER_INVOICE_DOCUMENT,
      `Supplier invoice ${invoice.invoiceNumber ?? supplierInvoiceId}`,
      { supplierInvoiceId },
      userId,
    );
  }

  async datevExport(exportId: string, viewTenantId: string | undefined, userId?: string): Promise<SpoolJobEntity> {
    const item = await this.datev.getExport(exportId, viewTenantId);

    return await this.create(
      SpoolJobKind.DATEV_EXPORT_DOWNLOAD,
      `DATEV export ${item.fileName ?? exportId}`,
      { exportId, viewTenantId: viewTenantId ?? null },
      userId,
    );
  }

  async accountingExport(q: AccountingExportQueryDto, userId?: string): Promise<SpoolJobEntity> {
    const scope = resolveAccountingScope(this.globalViews, q.viewTenantId);

    if (STATUTORY_ACCOUNTING_EXPORTS.includes(q.kind) && scope.tenantFilter !== null) {
      throw new BadRequestException('Statutory exports cover all tenants; use viewTenantId=all');
    }

    if (q.from > q.to) {
      throw new BadRequestException('Invalid date range');
    }

    return await this.create(
      SpoolJobKind.ACCOUNTING_EXPORT,
      `Accounting export ${q.kind} ${q.from} to ${q.to} (${scope.tenantFilter ?? 'all tenants'})`,
      { exportKind: q.kind, from: q.from, to: q.to, viewTenantId: q.viewTenantId ?? null },
      userId,
    );
  }

  async vatReturn(vatReturnId: string, userId?: string): Promise<SpoolJobEntity> {
    assertGlobalAccounting(this.globalViews);

    const row = await this.vatReturns.get(vatReturnId);

    return await this.create(
      SpoolJobKind.ACCOUNTING_VAT_RETURN,
      `VAT return ${row.definitionKey} ${row.periodStart} to ${row.periodEnd}`,
      { vatReturnId },
      userId,
    );
  }

  async accountingReceipt(
    storedFileId: string,
    viewTenantId: string | undefined,
    userId?: string,
  ): Promise<SpoolJobEntity> {
    resolveAccountingScope(this.globalViews, viewTenantId);

    return await this.create(
      SpoolJobKind.ACCOUNTING_RECEIPT,
      'Booking receipt',
      { storedFileId, viewTenantId: viewTenantId ?? null },
      userId,
    );
  }

  async accountingImportFile(importId: string, userId?: string): Promise<SpoolJobEntity> {
    const scope = resolveAccountingScope(this.globalViews);
    const record = await this.imports.getImport(importId, { tenantId: scope.requestTenantId, global: scope.global });

    return await this.create(
      SpoolJobKind.ACCOUNTING_IMPORT_FILE,
      `Statement file ${record.fileName ?? importId}`,
      { importId },
      userId,
    );
  }

  async costCenterJournal(q: CostCenterBookingsQueryDto, userId?: string): Promise<SpoolJobEntity> {
    const scope = resolveCostCenterReadScope(this.globalViews, q.viewTenantId);
    const { limit: _limit, offset: _offset, ...filters } = instanceToPlain(q) as Record<string, unknown>;

    return await this.create(
      SpoolJobKind.COST_CENTER_JOURNAL,
      `Cost center journal ${q.from ?? 'all'} to ${q.to ?? 'all'} (${scope.tenantFilter ?? 'all tenants'})`,
      { query: filters },
      userId,
    );
  }

  private async create(
    kind: SpoolJobKind,
    title: string,
    payload: Record<string, unknown>,
    userId: string | undefined,
  ): Promise<SpoolJobEntity> {
    return await this.spooler.create({
      kind,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title,
      payload,
      createdByUserId: userId ?? null,
    });
  }
}
