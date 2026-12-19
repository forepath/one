import { getTenantIdOrDefault, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { AccountingFxService } from '../accounting/services/accounting-fx.service';
import { TaxCategory } from '../constants/tax-category.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { InvoicePromotionApplicationsRepository } from '../repositories/invoice-promotion-applications.repository';
import { PlatformPdfSealService } from '../signing/services/platform-pdf-seal.service';
import type { CustomerReferenceSnapshot } from '../utils/customer-reference.utils';
import { buildInvoicePdfStorageKey } from '../utils/invoice-pdf-storage.util';
import { vatAccountingCurrency } from '../utils/vat-accounting-currency.util';

import type { BillingIssuerConfig } from './billing-issuer-config.service';
import { CustomerReferencesService } from './customer-references.service';
import {
  buildCreditNoteDocumentOptions,
  buildCreditNoteNumber,
  buildInvoiceDocumentOptions,
  buildPartialCreditNoteDocumentOptions,
  buildPartialCreditNoteNumber,
  buildZeroBalancePromotionalInvoiceDocumentOptions,
  type EInvoiceDocumentOptions,
  type EInvoiceTaxCurrency,
  withCustomerReferenceDocumentOptions,
} from './e-invoice-document-options';
import { EInvoiceEmbedService, type FacturXDocumentMetadata } from './e-invoice-embed.service';
import { EInvoiceFormatConfigService } from './e-invoice-format-config.service';
import { EInvoiceUblService } from './e-invoice-ubl.service';
import { EInvoiceXmlService } from './e-invoice-xml.service';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import { InvoicePdfHtmlRendererService } from './invoice-pdf-html-renderer.service';
import {
  buildCreditNotePdfPresentation,
  buildInvoicePdfPresentation,
  buildPartialCreditNotePdfPresentation,
} from './invoice-pdf-presentation.util';
import { InvoicePdfTemplateService } from './invoice-pdf-template.service';
import type { InvoicingPeriod } from './invoicing-period.util';
import { StoredFileRegistryService } from './stored-file-registry.service';

/** Factur-X title / author / language: "Invoice INV-2026-00001" ("Rechnung INV-2026-00001"), issuer name. */
export function facturXMetadata(
  documentTitle: string,
  documentNumber: string,
  issuer: Pick<BillingIssuerConfig, 'name'>,
  language?: OutputLanguage,
): FacturXDocumentMetadata {
  return {
    title: `${documentTitle} ${documentNumber}`,
    author: issuer.name,
    ...(language ? { language } : {}),
  };
}

export interface VoidDocumentGenerationResult {
  storageKey: string;
  documentNumber: string;
}

@Injectable()
export class InvoicePdfService {
  private readonly logger = new Logger(InvoicePdfService.name);

  constructor(
    private readonly eInvoiceXmlService: EInvoiceXmlService,
    private readonly eInvoiceEmbedService: EInvoiceEmbedService,
    private readonly invoicePdfTemplateService: InvoicePdfTemplateService,
    private readonly invoicePdfHtmlRendererService: InvoicePdfHtmlRendererService,
    private readonly invoicePromotionApplicationsRepository: InvoicePromotionApplicationsRepository,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    @Optional() private readonly einvoiceFormats?: EInvoiceFormatConfigService,
    @Optional() private readonly ublService?: EInvoiceUblService,
    @Optional() private readonly fx?: AccountingFxService,
    @Optional() private readonly customerReferences?: CustomerReferencesService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  /** Embedded platform seal (best effort), after every other change to the PDF (e-invoice XML embedding). */
  private async sealed(content: Buffer): Promise<Buffer> {
    return this.platformSeal ? await this.platformSeal.seal(content, { tenantId: getTenantIdOrDefault() }) : content;
  }

  private async supportingDocumentsFor(document: CustomerReferenceSnapshot & { userId: string }) {
    return (await this.customerReferences?.supportingDocumentsFor(document)) ?? [];
  }

  /**
   * BT-6 / BT-111 for invoices whose currency differs from the issuer's VAT accounting currency (EUR in euro
   * countries): the total VAT converted at the rate of the invoice date (issue date; credit notes use the original
   * invoice's date, so they mirror the invoice). Same currency or unknown issuer country: nothing (documents unchanged).
   * Without a rate (at most 14 days old) BT-6/BT-111 are left out with a warning instead of blocking the document.
   */
  async resolveTaxCurrency(
    invoice: Pick<InvoiceEntity, 'id' | 'currency' | 'issuedAt' | 'createdAt'>,
    issuer: Pick<BillingIssuerConfig, 'country'>,
    taxTotal: number | string,
  ): Promise<EInvoiceTaxCurrency | undefined> {
    const vatCurrency = vatAccountingCurrency(issuer.country);
    const invoiceCurrency = normalizeCurrency(invoice.currency);

    if (!vatCurrency || vatCurrency === invoiceCurrency) {
      return undefined;
    }

    const date = new Date(invoice.issuedAt ?? invoice.createdAt ?? new Date()).toISOString().slice(0, 10);
    const rate = this.fx ? await this.fx.findRate(invoiceCurrency, date, vatCurrency) : null;

    if (!rate || !(rate.rate > 0)) {
      this.logger.warn(
        `No ${invoiceCurrency}/${vatCurrency} exchange rate for ${date}; e-invoice of ${invoice.id} is written without VAT accounting currency (BT-6/BT-111)`,
      );

      return undefined;
    }

    const cents = Math.round((Math.abs(Number(taxTotal) || 0) / rate.rate) * 100);

    return { code: vatCurrency, taxTotal: (Number(taxTotal) < 0 ? -cents : cents) / 100 };
  }

  private async withTaxCurrency<T extends EInvoiceDocumentOptions>(
    options: T,
    invoice: InvoiceEntity,
    issuer: BillingIssuerConfig,
    taxTotal: number | string,
  ): Promise<T> {
    const taxCurrency = await this.resolveTaxCurrency(invoice, issuer, taxTotal);

    return taxCurrency ? { ...options, taxCurrency } : options;
  }

  /**
   * Standalone structured e-invoice of an issued invoice in its snapshotted format (UBL for XRechnung UBL /
   * Peppol / UBL, CII otherwise). Built deterministically from the frozen invoice data.
   */
  async buildStructuredXml(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
  ): Promise<{ xml: string; format: string; fileName: string }> {
    ({ buyer, purchaseOrderReference } = applyDocumentCustomerReferences(invoice, buyer, purchaseOrderReference));

    const definition = this.formatDefinition(invoice, buyer);
    const documentOptions = await this.withTaxCurrency(
      withCustomerReferenceDocumentOptions(
        buildInvoiceDocumentOptions(invoice),
        invoice,
        await this.supportingDocumentsFor(invoice),
      ),
      invoice,
      issuer,
      invoice.taxTotal,
    );
    const xml =
      definition.syntax === 'ubl' && this.ublService
        ? this.ublService.build(
            definition,
            invoice,
            lineItems,
            issuer,
            buyer,
            purchaseOrderReference,
            invoicingPeriod,
            documentOptions,
          )
        : this.eInvoiceXmlService.buildEn16931Xml(
            invoice,
            lineItems,
            issuer,
            buyer,
            purchaseOrderReference,
            invoicingPeriod,
            documentOptions,
            {
              guidelineId: definition.customizationId,
              buyerReference:
                buyer.buyerReference ?? (definition.requiresBuyerReference ? purchaseOrderReference : null),
            },
          );
    const base = (invoice.invoiceNumber ?? invoice.id).replace(/[^\w.-]/g, '_');

    return { xml, format: definition.format, fileName: `${base}-${definition.format}.xml` };
  }

  private formatDefinition(invoice: InvoiceEntity, buyer: CustomerProfileEntity) {
    return this.einvoiceFormats
      ? this.einvoiceFormats.definition(invoice.einvoiceFormat ?? this.einvoiceFormats.resolveForBuyer(buyer))
      : {
          format: 'factur-x-en16931',
          syntax: 'cii' as const,
          customizationId: 'urn:cen.eu:en16931:2017',
          facturXConformance: 'EN 16931' as const,
          requiresBuyerReference: false,
          requiresEndpoints: false,
        };
  }

  /** CII embedded in the hybrid PDF: Factur-X profiles and XRechnung CII embed their own guideline; UBL formats embed EN 16931. */
  private embeddedCiiProfile(invoice: InvoiceEntity, buyer: CustomerProfileEntity) {
    const definition = this.formatDefinition(invoice, buyer);

    if (definition.syntax === 'cii') {
      return {
        guidelineId: definition.customizationId,
        buyerReference: buyer.buyerReference ?? null,
        conformanceLevel: definition.facturXConformance,
      };
    }

    return {
      guidelineId: 'urn:cen.eu:en16931:2017',
      buyerReference: buyer.buyerReference ?? null,
      conformanceLevel: 'EN 16931' as const,
    };
  }

  async generateAndStore(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
  ): Promise<string> {
    ({ buyer, purchaseOrderReference } = applyDocumentCustomerReferences(invoice, buyer, purchaseOrderReference));

    const hasPromotionApplications = await this.invoicePromotionApplicationsRepository.hasApplicationsForInvoice(
      invoice.id,
    );
    const zeroBalancePromotional = Number(invoice.balanceDue) === 0 && hasPromotionApplications;
    const documentOptions = await this.withTaxCurrency(
      withCustomerReferenceDocumentOptions(
        zeroBalancePromotional
          ? buildZeroBalancePromotionalInvoiceDocumentOptions(invoice)
          : buildInvoiceDocumentOptions(invoice),
        invoice,
        await this.supportingDocumentsFor(invoice),
      ),
      invoice,
      issuer,
      invoice.taxTotal,
    );
    const embeddedProfile = this.embeddedCiiProfile(invoice, buyer);
    const xml = this.eInvoiceXmlService.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      documentOptions,
      embeddedProfile,
    );
    const storageKey = buildInvoicePdfStorageKey(invoice, '.pdf');
    const authenticityShortSha = await this.reserveAuthenticityShortSha(storageKey);
    const presentation = buildInvoicePdfPresentation(invoice, {
      zeroBalancePromotional,
      servicePeriod: invoicingPeriod,
      includePaymentQr: true,
    });
    const pdfBytes = await this.renderPdf(invoice, lineItems, issuer, buyer, presentation, authenticityShortSha);
    const embedded = await this.eInvoiceEmbedService.embedXmlInPdf(pdfBytes, xml, {
      ...facturXMetadata(presentation.documentTitle, presentation.documentNumber, issuer, presentation.language),
      conformanceLevel: embeddedProfile.conformanceLevel,
    });
    const content = await this.sealed(Buffer.from(embedded));

    await this.fileStorage.writeCustomerInvoiceFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.customerInvoices,
      storageKey,
      content,
    });

    return storageKey;
  }

  async generateVoidDocumentAndStore(
    invoice: InvoiceEntity,
    voidedAt: Date,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
    note?: string | null,
  ): Promise<VoidDocumentGenerationResult> {
    ({ buyer, purchaseOrderReference } = applyDocumentCustomerReferences(invoice, buyer, purchaseOrderReference));

    const originalInvoiceNumber = invoice.invoiceNumber;

    if (!originalInvoiceNumber) {
      throw new Error('Cannot generate void document without an invoice number');
    }

    const documentNumber = buildCreditNoteNumber(originalInvoiceNumber);
    // Credit notes are always in the language of the invoice they correct.
    const language = documentLanguageOf(invoice);
    const documentOptions = await this.withTaxCurrency(
      withCustomerReferenceDocumentOptions(
        buildCreditNoteDocumentOptions(documentNumber, voidedAt, originalInvoiceNumber, note),
        invoice,
        await this.supportingDocumentsFor(invoice),
      ),
      invoice,
      issuer,
      invoice.taxTotal,
    );
    const xml = this.eInvoiceXmlService.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      documentOptions,
    );
    const presentation = buildCreditNotePdfPresentation(
      documentNumber,
      voidedAt,
      originalInvoiceNumber,
      invoicingPeriod,
      note,
      language,
    );
    const storageKey = buildInvoicePdfStorageKey(invoice, '-void.pdf');
    const authenticityShortSha = await this.reserveAuthenticityShortSha(storageKey);
    const pdfBytes = await this.renderPdf(invoice, lineItems, issuer, buyer, presentation, authenticityShortSha);
    const embedded = await this.eInvoiceEmbedService.embedXmlInPdf(
      pdfBytes,
      xml,
      facturXMetadata(presentation.documentTitle, documentNumber, issuer, presentation.language),
    );
    const content = await this.sealed(Buffer.from(embedded));

    await this.fileStorage.writeCustomerInvoiceFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.customerInvoices,
      storageKey,
      content,
    });

    return { storageKey, documentNumber };
  }

  async generatePartialCreditDocumentAndStore(
    invoice: InvoiceEntity,
    issuedAt: Date,
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
    creditNet: number,
    creditGross: number,
    lineDescription: string,
    suffix: string,
    taxCategory: TaxCategory = TaxCategory.STANDARD,
  ): Promise<{ storageKey: string; documentNumber: string }> {
    ({ buyer, purchaseOrderReference } = applyDocumentCustomerReferences(invoice, buyer, purchaseOrderReference));

    const originalInvoiceNumber = invoice.invoiceNumber;

    if (!originalInvoiceNumber) {
      throw new Error('Cannot generate partial credit document without an invoice number');
    }

    const documentNumber = buildPartialCreditNoteNumber(originalInvoiceNumber, suffix);
    // Credit notes are always in the language of the invoice they correct.
    const language = documentLanguageOf(invoice);
    const syntheticLine = {
      id: 'synthetic-credit-line',
      invoiceId: invoice.id,
      position: 0,
      description: lineDescription,
      quantity: 1,
      unitPriceNet: creditNet,
      taxCategory,
      taxRate: creditNet > 0 ? Math.round(((creditGross - creditNet) / creditNet) * 10000) / 100 : 0,
      lineNet: creditNet,
      lineTax: Math.round((creditGross - creditNet) * 100) / 100,
      lineGross: creditGross,
    } as InvoiceLineItemEntity;
    // Header totals of the credit note are the credited amounts, not the original invoice's (BR-CO-10/13/15/16).
    const creditDocument = {
      ...invoice,
      subtotalNet: creditNet,
      taxTotal: syntheticLine.lineTax,
      totalGross: creditGross,
      balanceDue: creditGross,
      resolvedTaxRate: syntheticLine.taxRate,
    } as InvoiceEntity;
    const documentOptions = await this.withTaxCurrency(
      withCustomerReferenceDocumentOptions(
        buildPartialCreditNoteDocumentOptions(documentNumber, issuedAt, originalInvoiceNumber, creditGross, language),
        invoice,
        await this.supportingDocumentsFor(invoice),
      ),
      invoice,
      issuer,
      syntheticLine.lineTax,
    );
    const xml = this.eInvoiceXmlService.buildEn16931Xml(
      creditDocument,
      [syntheticLine],
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      documentOptions,
    );
    const presentation = buildPartialCreditNotePdfPresentation(
      documentNumber,
      issuedAt,
      originalInvoiceNumber,
      creditGross,
      invoicingPeriod,
      language,
    );
    const storageKey = buildInvoicePdfStorageKey(invoice, `-credit-${suffix}.pdf`);
    const authenticityShortSha = await this.reserveAuthenticityShortSha(storageKey);
    const pdfBytes = await this.renderPdf(
      creditDocument,
      [syntheticLine],
      issuer,
      buyer,
      presentation,
      authenticityShortSha,
    );
    const embedded = await this.eInvoiceEmbedService.embedXmlInPdf(
      pdfBytes,
      xml,
      facturXMetadata(presentation.documentTitle, documentNumber, issuer, presentation.language),
    );
    const content = await this.sealed(Buffer.from(embedded));

    await this.fileStorage.writeCustomerInvoiceFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.customerInvoices,
      storageKey,
      content,
    });

    return { storageKey, documentNumber };
  }

  async readPdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readCustomerInvoiceFile(storageKey);
  }

  private async reserveAuthenticityShortSha(storageKey: string): Promise<string | undefined> {
    if (!this.storedFileRegistry.isSigningEnabled()) {
      return undefined;
    }

    const reserved = await this.storedFileRegistry.reserve(
      getTenantIdOrDefault(),
      FileStorageScope.customerInvoices,
      storageKey,
    );

    return reserved.shas.short;
  }

  private async renderPdf(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    presentation = buildInvoicePdfPresentation(invoice),
    authenticityShortSha?: string,
  ): Promise<Uint8Array> {
    const html = this.invoicePdfTemplateService.buildHtml(
      invoice,
      lineItems,
      issuer,
      buyer,
      presentation,
      authenticityShortSha,
    );

    return await this.invoicePdfHtmlRendererService.renderHtmlToPdf(html);
  }
}

/**
 * The customer's references of an invoice (and its credit documents): its own order reference replaces the derived
 * purchase order reference (BT-13; subscription / order number otherwise) and its buyer reference overrides the
 * profile value (BT-10).
 */
export function applyDocumentCustomerReferences(
  document: Pick<InvoiceEntity, 'customerOrderReference' | 'buyerReference'>,
  buyer: CustomerProfileEntity,
  purchaseOrderReference: string,
): { buyer: CustomerProfileEntity; purchaseOrderReference: string } {
  const orderReference = document.customerOrderReference?.trim();
  const buyerReference = document.buyerReference?.trim();

  return {
    buyer: buyerReference ? ({ ...buyer, buyerReference } as CustomerProfileEntity) : buyer,
    purchaseOrderReference: orderReference || purchaseOrderReference,
  };
}
