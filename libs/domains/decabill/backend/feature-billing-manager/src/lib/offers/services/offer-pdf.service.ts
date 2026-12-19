import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Optional } from '@nestjs/common';

import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import type { BillingIssuerConfig } from '../../services/billing-issuer-config.service';
import { CustomerReferencesService } from '../../services/customer-references.service';
import {
  buildOfferDocumentOptions,
  type EInvoiceDocumentOptions,
  withCustomerReferenceDocumentOptions,
} from '../../services/e-invoice-document-options';
import { EInvoiceEmbedService } from '../../services/e-invoice-embed.service';
import { EInvoiceXmlService } from '../../services/e-invoice-xml.service';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { facturXMetadata } from '../../services/invoice-pdf.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';
import { buildOfferPdfStorageKey } from '../utils/offer-pdf-storage.util';

import { buildOfferPdfPresentation, type OfferPdfPresentationOptions } from './offer-pdf-presentation.util';
import {
  mapOfferLinesToInvoiceLineItems,
  mapOfferToInvoiceDocument,
  OfferPdfTemplateService,
} from './offer-pdf-template.service';

/** Another document rendered from the offer (order confirmation). */
export interface OfferDocumentVariant {
  presentation: OfferPdfPresentationOptions;
  documentOptions: EInvoiceDocumentOptions;
  storageKey: string;
}

@Injectable()
export class OfferPdfService {
  constructor(
    private readonly eInvoiceXmlService: EInvoiceXmlService,
    private readonly eInvoiceEmbedService: EInvoiceEmbedService,
    private readonly offerPdfTemplateService: OfferPdfTemplateService,
    private readonly invoicePdfHtmlRendererService: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    @Optional() private readonly customerReferences?: CustomerReferencesService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  /** Embedded platform seal (best effort), after every other change to the PDF (e-invoice XML embedding). */
  private async sealed(content: Buffer): Promise<Buffer> {
    return this.platformSeal ? await this.platformSeal.seal(content, { tenantId: getTenantIdOrDefault() }) : content;
  }

  /**
   * Renders and stores the offer PDF, or another document of the offer (`variant`: the order confirmation) with the
   * same lines, terms and embedded e-invoice XML under its own number, date and storage key.
   */
  async generateAndStore(
    offer: OfferEntity,
    lineItems: OfferLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    variant?: OfferDocumentVariant,
  ): Promise<string> {
    const invoiceDocument = mapOfferToInvoiceDocument(offer);
    const invoiceLines = mapOfferLinesToInvoiceLineItems(offer.id, lineItems);
    const presentation = variant?.presentation ?? buildOfferPdfPresentation(offer);
    const documentDate = variant ? presentation.issueDate : (offer.archivedAt ?? new Date());
    const documentOptions = withCustomerReferenceDocumentOptions(
      variant?.documentOptions ?? buildOfferDocumentOptions(offer),
      offer,
      (await this.customerReferences?.supportingDocumentsFor(offer)) ?? [],
    );
    // The customer's order reference (BT-13) and buyer reference override (BT-10) once known; else the document number.
    const buyerReference = offer.buyerReference?.trim() || null;
    const xml = this.eInvoiceXmlService.buildEn16931Xml(
      invoiceDocument,
      invoiceLines,
      issuer,
      buyer,
      offer.customerOrderReference?.trim() || presentation.documentNumber,
      { periodStart: documentDate, periodEnd: documentDate },
      documentOptions,
      buyerReference ? { buyerReference } : undefined,
    );
    const storageKey = variant?.storageKey ?? buildOfferPdfStorageKey(offer);
    let authenticityShortSha: string | undefined;

    if (this.storedFileRegistry.isSigningEnabled()) {
      const reserved = await this.storedFileRegistry.reserve(
        getTenantIdOrDefault(),
        FileStorageScope.customerOffers,
        storageKey,
      );

      authenticityShortSha = reserved.shas.short;
    }

    const html = this.offerPdfTemplateService.buildHtml(
      offer,
      lineItems,
      issuer,
      buyer,
      presentation,
      authenticityShortSha,
    );
    const pdfBytes = await this.invoicePdfHtmlRendererService.renderHtmlToPdf(html);
    const embedded = await this.eInvoiceEmbedService.embedXmlInPdf(
      pdfBytes,
      xml,
      facturXMetadata(presentation.documentTitle, presentation.documentNumber, issuer, presentation.language),
    );
    const content = await this.sealed(Buffer.from(embedded));

    await this.fileStorage.writeCustomerOfferFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.customerOffers,
      storageKey,
      content,
    });

    return storageKey;
  }

  async readPdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readCustomerOfferFile(storageKey);
  }
}
