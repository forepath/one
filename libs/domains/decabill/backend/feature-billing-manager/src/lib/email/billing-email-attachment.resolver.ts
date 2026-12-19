import type { EmailAttachmentRef, EmailAttachmentResolver } from '@forepath/shared/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DocumentEntity } from '../documents/entities/document.entity';
import { CollectionCasesRepository, DunningNoticesRepository } from '../dunning/repositories/dunning.repositories';
import { OffersRepository } from '../offers/repositories/offers.repository';
import { OfferPdfService } from '../offers/services/offer-pdf.service';
import { ProjectEffortReportPdfService } from '../projects/services/project-effort-report-pdf.service';
import { InvoiceCreditDocumentsRepository } from '../repositories/invoice-credit-documents.repository';
import { InvoiceVoidDocumentsRepository } from '../repositories/invoice-void-documents.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { InvoicePdfService } from '../services/invoice-pdf.service';

type AttachmentSource = 'invoice' | 'offer' | 'dunning_notice' | 'collection_case' | 'signed_document';

/**
 * Resolves email PDF attachments only after verifying the storage key belongs to
 * a tenant-scoped invoice, void, or credit document (or its effort report), to a tenant-scoped, non-draft offer (or
 * the order confirmation of an accepted one), to a
 * dunning notice or to a collection case file (each read from its own storage area).
 * Offer PDFs live in their own storage area and are read from there.
 */
@Injectable()
export class BillingEmailAttachmentResolver implements EmailAttachmentResolver {
  constructor(
    private readonly invoicePdfService: InvoicePdfService,
    private readonly effortReportPdfService: ProjectEffortReportPdfService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly voidDocumentsRepository: InvoiceVoidDocumentsRepository,
    private readonly creditDocumentsRepository: InvoiceCreditDocumentsRepository,
    @Optional() private readonly offersRepository?: OffersRepository,
    @Optional() private readonly offerPdfService?: OfferPdfService,
    @Optional() private readonly dunningNoticesRepository?: DunningNoticesRepository,
    @Optional() private readonly collectionCasesRepository?: CollectionCasesRepository,
    @Optional() private readonly fileStorage?: FileStorageService,
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  async resolve(refs: EmailAttachmentRef[]): Promise<Array<{ filename: string; content: Buffer }>> {
    const attachments: Array<{ filename: string; content: Buffer }> = [];

    for (const ref of refs) {
      const content = await this.readAuthorizedAttachment(ref);

      attachments.push({ filename: ref.filename, content });
    }

    return attachments;
  }

  private async readAuthorizedAttachment(ref: EmailAttachmentRef): Promise<Buffer> {
    const source = await this.resolveAuthorizedSource(ref.storageKey);

    if (!source) {
      throw new Error('Email attachment storage key is not authorized for this tenant');
    }

    if (source === 'dunning_notice' && this.fileStorage) {
      return await this.fileStorage.readFile(FileStorageScope.customerDunning, ref.storageKey);
    }

    if (source === 'collection_case' && this.fileStorage) {
      return await this.fileStorage.readFile(FileStorageScope.customerCollections, ref.storageKey);
    }

    if (source === 'signed_document' && this.fileStorage) {
      return await this.fileStorage.readFile(FileStorageScope.documentsSigned, ref.storageKey);
    }

    if (source === 'offer' && this.offerPdfService) {
      return await this.offerPdfService.readPdf(ref.storageKey);
    }

    // `time-report-` = emails queued before the rename to effort reports.
    if (ref.filename.startsWith('effort-report-') || ref.filename.startsWith('time-report-')) {
      return await this.effortReportPdfService.readPdf(ref.storageKey);
    }

    return await this.invoicePdfService.readPdf(ref.storageKey);
  }

  private async resolveAuthorizedSource(storageKey: string): Promise<AttachmentSource | null> {
    if (await this.invoicesRepository.existsAuthorizedByPdfOrEffortReportStorageKey(storageKey)) {
      return 'invoice';
    }

    if (await this.voidDocumentsRepository.existsAuthorizedByPdfStorageKey(storageKey)) {
      return 'invoice';
    }

    if (await this.creditDocumentsRepository.existsAuthorizedByPdfStorageKey(storageKey)) {
      return 'invoice';
    }

    if (this.offersRepository && this.offerPdfService) {
      if (await this.offersRepository.existsAuthorizedByPdfStorageKey(storageKey)) {
        return 'offer';
      }

      // Order confirmations of accepted offers live next to the offer PDFs.
      if (await this.offersRepository.existsAuthorizedByConfirmationPdfStorageKey(storageKey)) {
        return 'offer';
      }
    }

    if (await this.dunningNoticesRepository?.existsByPdfStorageKey(storageKey)) {
      return 'dunning_notice';
    }

    if (await this.collectionCasesRepository?.existsByStorageKey(storageKey)) {
      return 'collection_case';
    }

    // Final signed PDFs of completed documents (their own storage area).
    if (
      this.dataSource &&
      (await this.dataSource
        .getRepository(DocumentEntity)
        .exists({ where: { tenantId: getTenantIdOrDefault(), finalStorageKey: storageKey } }))
    ) {
      return 'signed_document';
    }

    return null;
  }
}
