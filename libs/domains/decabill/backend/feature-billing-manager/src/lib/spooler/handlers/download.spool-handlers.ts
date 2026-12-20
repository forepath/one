import { createHash } from 'node:crypto';

import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';
import { FileStorageService } from '@forepath/shared/backend/util-file-storage';
import {
  FileStorageScope,
  type FileStorageScope as FileStorageScopeType,
} from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isUUID, validate } from 'class-validator';

import { AccountingExportService } from '../../accounting/exports/accounting-export.service';
import { AccountingAdminService } from '../../accounting/services/accounting-admin.service';
import { AccountingBankImportService } from '../../accounting/services/accounting-bank-import.service';
import { AccountingConfigService } from '../../accounting/services/accounting-config.service';
import { AccountingVatReturnService } from '../../accounting/services/accounting-vat-return.service';
import { assertGlobalAccounting, resolveAccountingScope } from '../../accounting/utils/accounting-scope.util';
import { CostCenterBookingsQueryDto } from '../../cost-centers/dto/cost-center.dto';
import { CostCentersAdminService } from '../../cost-centers/services/cost-centers-admin.service';
import { resolveCostCenterReadScope } from '../../cost-centers/utils/cost-center-scope.util';
import { DocumentDeliveryClaimsService } from '../../documents/services/document-delivery-claims.service';
import { CollectionService } from '../../dunning/services/collection.service';
import { DunningService } from '../../dunning/services/dunning.service';
import { OffersAdminService } from '../../offers/services/offers-admin.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { DatevExportAdminService } from '../../services/datev-export-admin.service';
import { InvoiceService } from '../../services/invoice.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { SupplierInvoicesAdminService } from '../../services/supplier-invoices-admin.service';
import { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import {
  ACCOUNTING_EXPORT_KINDS,
  INVOICE_DOCUMENT_VARIANTS,
  type InvoiceDocumentVariant,
  STATUTORY_ACCOUNTING_EXPORTS,
} from '../spool-download.constants';
import {
  SpoolPermanentError,
  type SpoolKindHandler,
  type SpoolOutputFile,
  type SpoolRunResult,
} from '../spool-kind-handler.interface';
import { SpoolJobKind } from '../spooler.constants';

const PDF = 'application/pdf';

function safeFileName(name: string, fallback = 'document'): string {
  return name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200) || fallback;
}

function uuidOf(job: SpoolJobEntity, key: string): string {
  const value = job.payload[key];

  if (typeof value !== 'string' || !isUUID(value, '4')) {
    throw new SpoolPermanentError('Invalid download job input');
  }

  return value;
}

function stringOf(job: SpoolJobEntity, key: string, allowed?: readonly string[]): string | undefined {
  const value = job.payload[key];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string' || value.length > 64 || (allowed && !allowed.includes(value))) {
    throw new SpoolPermanentError('Invalid download job input');
  }

  return value;
}

/** Missing or foreign records cannot appear later: no retries (404 / 403 / 400 end the job anyway). */
function permanentOnMissing<T>(promise: Promise<T>): Promise<T> {
  return promise.catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      throw new SpoolPermanentError(error.message);
    }

    throw error;
  });
}

/**
 * Files spooled exports into the file explorer (signed registry): `export/accounting/…` and
 * `export/cost-centers/…` under the exported tenant (the requesting tenant for "all tenants" exports).
 */
@Injectable()
export class SpoolExportArchiveService {
  constructor(
    private readonly fileStorage: FileStorageService,
    private readonly registry: StoredFileRegistryService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  async archive(
    scope: FileStorageScopeType,
    ownerTenantId: string,
    output: SpoolOutputFile,
    now = new Date(),
  ): Promise<{ storedFileId: string; storageKey: string }> {
    // Generated PDFs (logbooks, accident reports, ...) get the platform seal; the job's download is the sealed file.
    if (this.platformSeal) {
      output.content = await runWithTenantId(ownerTenantId, () =>
        this.platformSeal!.seal(output.content, { tenantId: ownerTenantId }),
      );
    }

    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
    const hash = createHash('sha256').update(output.content).digest('hex').slice(0, 8);
    const storageKey = `${safeFileName(ownerTenantId, 'tenant')}/${now.toISOString().slice(0, 4)}/${stamp}-${hash}-${safeFileName(output.fileName, 'export')}`;

    await this.fileStorage.writeFile(scope, storageKey, output.content);

    const stored = await runWithTenantId(ownerTenantId, () =>
      this.registry.registerFromBuffer({ tenantId: ownerTenantId, scope, storageKey, content: output.content }),
    );

    return { storedFileId: stored.id, storageKey };
  }
}

/** `print.invoice_document`: invoice PDF, credit note, effort report or e-invoice XML (same sources as the GET routes). */
@Injectable()
export class InvoiceDocumentSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.INVOICE_DOCUMENT;

  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly invoiceService: InvoiceService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const invoiceId = uuidOf(job, 'invoiceId');
    const variant = (stringOf(job, 'variant', INVOICE_DOCUMENT_VARIANTS) ?? 'invoice') as InvoiceDocumentVariant;
    const invoice = await this.invoices.findById(invoiceId);

    if (!invoice) {
      throw new SpoolPermanentError('Invoice not found');
    }

    const number = invoice.invoiceNumber ?? invoiceId;

    switch (variant) {
      case 'void':
        return {
          output: {
            content: await permanentOnMissing(this.invoiceService.getVoidPdfBuffer(invoiceId, invoice.subscriptionId)),
            fileName: safeFileName(`${number}-void.pdf`),
            contentType: PDF,
          },
        };
      case 'effort_report':
        return {
          output: {
            content: await permanentOnMissing(
              this.invoiceService.getEffortReportPdfBuffer(invoiceId, invoice.subscriptionId),
            ),
            fileName: safeFileName(`effort-report-${number}.pdf`),
            contentType: PDF,
          },
        };

      case 'einvoice': {
        const result = await permanentOnMissing(this.invoiceService.getStructuredEinvoice(invoiceId));

        return {
          output: {
            content: Buffer.from(result.xml, 'utf8'),
            fileName: safeFileName(result.fileName),
            contentType: 'application/xml; charset=utf-8',
          },
        };
      }

      default:
        return {
          output: {
            content: await permanentOnMissing(this.invoiceService.getPdfBuffer(invoiceId, invoice.subscriptionId)),
            fileName: safeFileName(`${number}.pdf`),
            contentType: PDF,
          },
        };
    }
  }
}

/** `print.dunning_notice`. */
@Injectable()
export class DunningNoticeSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.DUNNING_NOTICE;

  constructor(private readonly dunning: DunningService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const { notice, content } = await permanentOnMissing(this.dunning.noticePdf(uuidOf(job, 'noticeId')));

    return { output: { content, fileName: safeFileName(`${notice.number}.pdf`), contentType: PDF } };
  }
}

/** `print.collection_case_file`: the case file PDF or its JSON data. */
@Injectable()
export class CollectionCaseFileSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.COLLECTION_CASE_FILE;

  constructor(private readonly collection: CollectionService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const kind = (stringOf(job, 'fileKind', ['pdf', 'json']) ?? 'pdf') as 'pdf' | 'json';
    const { fileName, content } = await permanentOnMissing(this.collection.caseFile(uuidOf(job, 'caseId'), kind));

    return {
      output: { content, fileName: safeFileName(fileName), contentType: kind === 'pdf' ? PDF : 'application/json' },
    };
  }
}

/** `print.offer_document`: the offer PDF, or its order confirmation (`document: confirmation`). */
@Injectable()
export class OfferDocumentSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.OFFER_DOCUMENT;

  constructor(private readonly offers: OffersAdminService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const offerId = uuidOf(job, 'offerId');
    const confirmation = stringOf(job, 'document', ['offer', 'confirmation']) === 'confirmation';
    const { buffer, filename } = await permanentOnMissing(
      confirmation ? this.offers.readConfirmationPdf(offerId) : this.offers.readPdf(offerId),
    );

    return { output: { content: buffer, fileName: safeFileName(filename), contentType: PDF } };
  }
}

/** `print.signed_document`: final signed PDF (default) or content PDF of a signable document. */
@Injectable()
export class SignedDocumentSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.SIGNED_DOCUMENT;

  constructor(
    private readonly fileStorage: FileStorageService,
    @Optional() private readonly documents?: DocumentDeliveryClaimsService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const documentId = uuidOf(job, 'documentId');
    const which = stringOf(job, 'document', ['final', 'content']) === 'content' ? 'content' : 'final';
    const document = await this.documents?.findById(documentId);
    const storageKey = which === 'final' ? document?.finalStorageKey : document?.contentStorageKey;

    if (!document || !storageKey) {
      throw new SpoolPermanentError('The document has no such PDF');
    }

    const content = await permanentOnMissing(this.fileStorage.readFile(FileStorageScope.documentsSigned, storageKey));
    const fileName = which === 'final' ? `${document.number}-signed.pdf` : `${document.number}.pdf`;

    return { output: { content, fileName: safeFileName(fileName), contentType: PDF } };
  }
}

/** `print.supplier_invoice_document`. */
@Injectable()
export class SupplierInvoiceDocumentSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.SUPPLIER_INVOICE_DOCUMENT;

  constructor(private readonly supplierInvoices: SupplierInvoicesAdminService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const { buffer, fileName } = await permanentOnMissing(
      this.supplierInvoices.downloadDocument(uuidOf(job, 'supplierInvoiceId')),
    );

    return { output: { content: buffer, fileName: safeFileName(fileName), contentType: PDF } };
  }
}

/** `export.datev_download`: the stored ZIP of a DATEV export (tenant / global-view checks as on the GET route). */
@Injectable()
export class DatevExportDownloadSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.DATEV_EXPORT_DOWNLOAD;

  constructor(private readonly datev: DatevExportAdminService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const { buffer, fileName } = await permanentOnMissing(
      this.datev.downloadExport(uuidOf(job, 'exportId'), stringOf(job, 'viewTenantId')),
    );

    return { output: { content: buffer, fileName: safeFileName(fileName), contentType: 'application/zip' } };
  }
}

/** Accounting jobs need accounting to (still) be enabled. */
function assertAccountingEnabled(config: AccountingConfigService): void {
  if (!config.isEnabled()) {
    throw new SpoolPermanentError('Accounting is not enabled');
  }
}

/**
 * `export.accounting`: journal / trial balance CSV or a statutory export. The scope is resolved again in the job's
 * tenant (global views may have been revoked meanwhile); the file is archived under `export/accounting`.
 */
@Injectable()
export class AccountingExportSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.ACCOUNTING_EXPORT;

  constructor(
    private readonly config: AccountingConfigService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly exports: AccountingExportService,
    private readonly archive: SpoolExportArchiveService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    assertAccountingEnabled(this.config);

    const kind = stringOf(job, 'exportKind', ACCOUNTING_EXPORT_KINDS) as (typeof ACCOUNTING_EXPORT_KINDS)[number];
    const from = stringOf(job, 'from');
    const to = stringOf(job, 'to');

    if (!kind || !from || !to) {
      throw new SpoolPermanentError('Invalid download job input');
    }

    const scope = resolveAccountingScope(this.globalViews, stringOf(job, 'viewTenantId'));

    if (STATUTORY_ACCOUNTING_EXPORTS.includes(kind) && scope.tenantFilter !== null) {
      throw new SpoolPermanentError('Statutory exports cover all tenants');
    }

    const file = await this.exports.export(kind, from, to, scope.tenantFilter).catch((error: unknown) => {
      if (error instanceof BadRequestException) {
        throw new SpoolPermanentError(error.message);
      }

      throw error;
    });
    const output = {
      content: file.content,
      fileName: safeFileName(file.fileName, 'export'),
      contentType: file.contentType,
    };
    const archived = await this.archive.archive(
      FileStorageScope.accountingExports,
      scope.tenantFilter ?? getTenantIdOrDefault(),
      output,
    );

    return {
      output,
      payload: { archivedStoredFileId: archived.storedFileId, archivedStorageKey: archived.storageKey },
    };
  }
}

/** `export.accounting_vat_return`: entity-wide (global access), archived under `export/accounting`. */
@Injectable()
export class AccountingVatReturnSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.ACCOUNTING_VAT_RETURN;

  constructor(
    private readonly config: AccountingConfigService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly vatReturns: AccountingVatReturnService,
    private readonly archive: SpoolExportArchiveService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    assertAccountingEnabled(this.config);
    assertGlobalAccounting(this.globalViews);

    const file = await permanentOnMissing(this.vatReturns.csvFile(uuidOf(job, 'vatReturnId')));
    const output = {
      content: file.content,
      fileName: safeFileName(file.fileName, 'vat-return.csv'),
      contentType: file.contentType,
    };
    const archived = await this.archive.archive(FileStorageScope.accountingExports, getTenantIdOrDefault(), output);

    return {
      output,
      payload: { archivedStoredFileId: archived.storedFileId, archivedStorageKey: archived.storageKey },
    };
  }
}

/** `print.accounting_receipt`: a receipt linked to a journal entry of the scope. */
@Injectable()
export class AccountingReceiptSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.ACCOUNTING_RECEIPT;

  constructor(
    private readonly config: AccountingConfigService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly admin: AccountingAdminService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    assertAccountingEnabled(this.config);

    const scope = resolveAccountingScope(this.globalViews, stringOf(job, 'viewTenantId'));
    const { buffer, fileName } = await permanentOnMissing(
      this.admin.downloadReceipt(uuidOf(job, 'storedFileId'), scope),
    );

    return {
      output: { content: buffer, fileName: safeFileName(fileName, 'receipt'), contentType: 'application/octet-stream' },
    };
  }
}

/** `print.accounting_import_file`: the original statement file of a bank import. */
@Injectable()
export class AccountingImportFileSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.ACCOUNTING_IMPORT_FILE;

  constructor(
    private readonly config: AccountingConfigService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly imports: AccountingBankImportService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    assertAccountingEnabled(this.config);

    const scope = resolveAccountingScope(this.globalViews);
    const { buffer, fileName } = await permanentOnMissing(
      this.imports.downloadImportFile(uuidOf(job, 'importId'), {
        tenantId: scope.requestTenantId,
        global: scope.global,
      }),
    );

    return {
      output: {
        content: buffer,
        fileName: safeFileName(fileName, 'statement'),
        contentType: 'application/octet-stream',
      },
    };
  }
}

/** `export.cost_center_journal`: the filtered cost center journal as CSV, archived under `export/cost-centers`. */
@Injectable()
export class CostCenterJournalSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.COST_CENTER_JOURNAL;

  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly costCenters: CostCentersAdminService,
    private readonly archive: SpoolExportArchiveService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const query = plainToInstance(CostCenterBookingsQueryDto, job.payload['query'] ?? {});

    if ((await validate(query, { whitelist: true, forbidNonWhitelisted: true })).length > 0) {
      throw new SpoolPermanentError('Invalid download job input');
    }

    const scope = resolveCostCenterReadScope(this.globalViews, query.viewTenantId);
    const csv = await permanentOnMissing(this.costCenters.exportBookingsCsv(scope, query));
    const fileName = `cost-center-journal-${query.from ?? 'all'}-${query.to ?? 'all'}.csv`;
    const output = {
      content: Buffer.from(csv, 'utf8'),
      fileName: safeFileName(fileName),
      contentType: 'text/csv; charset=utf-8',
    };
    const archived = await this.archive.archive(
      FileStorageScope.costCenterExports,
      scope.tenantFilter ?? getTenantIdOrDefault(),
      output,
    );

    return {
      output,
      payload: { archivedStoredFileId: archived.storedFileId, archivedStorageKey: archived.storageKey },
    };
  }
}

export const DOWNLOAD_SPOOL_HANDLERS = [
  InvoiceDocumentSpoolHandler,
  DunningNoticeSpoolHandler,
  CollectionCaseFileSpoolHandler,
  OfferDocumentSpoolHandler,
  SignedDocumentSpoolHandler,
  SupplierInvoiceDocumentSpoolHandler,
  DatevExportDownloadSpoolHandler,
  AccountingExportSpoolHandler,
  AccountingVatReturnSpoolHandler,
  AccountingReceiptSpoolHandler,
  AccountingImportFileSpoolHandler,
  CostCenterJournalSpoolHandler,
] as const;
