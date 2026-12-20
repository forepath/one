import { getTenantIdOrDefault, resolveOutputLanguage, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Optional } from '@nestjs/common';

import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { SupplierInvoiceLineItemEntity } from '../entities/supplier-invoice-line-item.entity';
import type { SupplierInvoiceEntity } from '../entities/supplier-invoice.entity';
import type { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { PlatformPdfSealService } from '../signing/services/platform-pdf-seal.service';
import { buildSupplierInvoicePdfStorageKey } from '../utils/supplier-invoice-pdf-storage.util';

import type { BillingIssuerConfig } from './billing-issuer-config.service';
import { BILLING_DEFAULT_LANGUAGE_KEY, BillingOutputLanguageService } from './billing-output-language.service';
import { InvoicePdfHtmlRendererService } from './invoice-pdf-html-renderer.service';
import { buildInvoicePdfPresentation } from './invoice-pdf-presentation.util';
import { InvoicePdfTemplateService } from './invoice-pdf-template.service';
import { StoredFileRegistryService } from './stored-file-registry.service';

@Injectable()
export class SupplierInvoicePdfService {
  constructor(
    private readonly invoicePdfTemplateService: InvoicePdfTemplateService,
    private readonly invoicePdfHtmlRendererService: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    @Optional() private readonly languages?: BillingOutputLanguageService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  /** Embedded platform seal (best effort), after every other change to the PDF (e-invoice XML embedding). */
  private async sealed(content: Buffer): Promise<Buffer> {
    return this.platformSeal ? await this.platformSeal.seal(content, { tenantId: getTenantIdOrDefault() }) : content;
  }

  /** Internal copy of a received document: always in the tenant default language. */
  private outputLanguage(): OutputLanguage {
    return this.languages?.defaultLanguage() ?? resolveOutputLanguage(process.env[BILLING_DEFAULT_LANGUAGE_KEY]);
  }

  async generateAndStore(
    invoice: SupplierInvoiceEntity,
    lineItems: SupplierInvoiceLineItemEntity[],
    supplier: SupplierProfileEntity,
    recipient: BillingIssuerConfig,
  ): Promise<string> {
    const pdfBytes = await this.renderPdf(invoice, lineItems, supplier, recipient);
    const storageKey = buildSupplierInvoicePdfStorageKey(invoice, '.pdf');
    const content = await this.sealed(Buffer.from(pdfBytes));

    await this.fileStorage.writeSupplierInvoiceFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: supplier.tenantId || getTenantIdOrDefault(),
      scope: FileStorageScope.supplierInvoices,
      storageKey,
      content,
    });

    return storageKey;
  }

  async readPdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readSupplierInvoiceFile(storageKey);
  }

  private async renderPdf(
    invoice: SupplierInvoiceEntity,
    lineItems: SupplierInvoiceLineItemEntity[],
    supplier: SupplierProfileEntity,
    recipient: BillingIssuerConfig,
  ): Promise<Uint8Array> {
    const issuer = this.supplierAsIssuer(supplier);
    const buyer = this.recipientAsBuyer(recipient, invoice);
    const invoiceView = this.toInvoiceView(invoice);
    const lineItemViews = lineItems.map((line) => this.toLineItemView(line));
    const presentation = {
      ...buildInvoicePdfPresentation(invoiceView, {
        documentIssueDate: invoice.issueDate,
        language: this.outputLanguage(),
      }),
      // Copy of a document the supplier issued: same brand color as all documents, but never the own logo.
      ownLogo: false,
    };
    const html = this.invoicePdfTemplateService.buildHtml(invoiceView, lineItemViews, issuer, buyer, presentation);

    return await this.invoicePdfHtmlRendererService.renderHtmlToPdf(html);
  }

  private supplierAsIssuer(supplier: SupplierProfileEntity): BillingIssuerConfig {
    const name =
      supplier.company?.trim() ||
      [supplier.firstName, supplier.lastName].filter(Boolean).join(' ').trim() ||
      supplier.supplierNumber;

    return {
      name,
      vatId: supplier.vatId ?? '',
      addressLine1: supplier.addressLine1 ?? '',
      addressLine2: supplier.addressLine2 ?? undefined,
      postalCode: supplier.postalCode ?? '',
      city: supplier.city ?? '',
      country: supplier.country ?? '',
      email: supplier.email,
    };
  }

  private recipientAsBuyer(recipient: BillingIssuerConfig, _invoice: SupplierInvoiceEntity): CustomerProfileEntity {
    return {
      company: recipient.name,
      vatId: recipient.vatId,
      addressLine1: recipient.addressLine1,
      addressLine2: recipient.addressLine2,
      postalCode: recipient.postalCode,
      city: recipient.city,
      country: recipient.country,
      email: recipient.email,
      buyerVatId: recipient.vatId,
      buyerCountry: recipient.country,
    } as CustomerProfileEntity & { buyerVatId?: string; buyerCountry?: string };
  }

  private toInvoiceView(invoice: SupplierInvoiceEntity): InvoiceEntity {
    return {
      ...invoice,
      userId: invoice.supplierId,
      pdfStorageKey: invoice.documentStorageKey,
    } as unknown as InvoiceEntity;
  }

  private toLineItemView(line: SupplierInvoiceLineItemEntity): InvoiceLineItemEntity {
    return line as unknown as InvoiceLineItemEntity;
  }
}
