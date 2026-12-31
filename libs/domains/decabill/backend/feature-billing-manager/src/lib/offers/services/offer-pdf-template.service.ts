import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from '@forepath/shared/backend';
import { Injectable, Optional } from '@nestjs/common';

import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import type { InvoiceLineItemEntity } from '../../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import {
  type BillingDocumentBranding,
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from '../../services/billing-document-branding-config.service';
import type { BillingIssuerConfig } from '../../services/billing-issuer-config.service';
import {
  documentEnumLabel,
  documentLanguageOf,
  formatDocumentAmount,
  formatDocumentDate,
} from '../../services/invoice-pdf-amount.util';
import { localizeTaxNote } from '../../services/tax-treatment.service';
import { resolveCountryDisplayName } from '../../utils/country-display-name.util';
import { normalizeDocumentNote } from '../../utils/document-note.utils';
import { deliveryTermsFromColumns, formatDeliveryTerms, formatPaymentTerms } from '../../utils/document-terms.utils';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';
import { loadOfferPdfTemplate } from '../templates/offer-pdf-template.loader';
import { describeOfferStartPrices } from '../utils/map-offer-line-items.util';

import type { OfferPdfPresentationOptions } from './offer-pdf-presentation.util';
import { buildOfferPdfPresentation } from './offer-pdf-presentation.util';

export interface OfferPdfViewModel {
  /** Output language of the document: read by the template's `{{t}}` labels (also `<html lang>`). */
  lang: OutputLanguage;
  documentTitle: string;
  documentNumberLabel: string;
  invoiceNumber: string;
  issueDateLabel: string;
  issueDate: string;
  expiresAt?: string;
  showExpiresAt: boolean;
  showDueDate: boolean;
  showBalanceDue: boolean;
  statusLabel: string;
  currency: string;
  issuer: {
    name: string;
    lines: string[];
    vatId?: string;
    email?: string;
  };
  buyer: {
    name: string;
    lines: string[];
    vatId?: string;
    email?: string;
  };
  lineItems: Array<{
    position: number;
    description: string;
    quantity: string;
    unitPriceNet: string;
    taxRate: string;
    lineNet: string;
    lineTax: string;
    lineGross: string;
  }>;
  subtotalNet: string;
  taxTotal: string;
  totalGross: string;
  balanceDue: string;
  taxNote?: string;
  taxModeLabel?: string;
  paymentTerms?: string;
  deliveryTerms?: string;
  showDocumentTerms: boolean;
  /** Free-text document note (also embedded as BT-22 document note). */
  note?: string;
  /** Further header cards (order confirmation). */
  metaCards: Array<{ label: string; value: string }>;
  /** Extra sections before the notes (order confirmation). */
  sections: Array<{ heading: string; lines: string[] }>;
  authenticityShortSha?: string;
  /** Logo and accent color (`BILLING_DOCUMENT_*`). */
  branding: BillingDocumentBranding;
}

@Injectable()
export class OfferPdfTemplateService {
  private readonly compiledTemplate = billingPdfHandlebars.compile(loadOfferPdfTemplate());

  constructor(@Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService) {}

  buildHtml(
    offer: OfferEntity,
    lineItems: OfferLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    presentation: OfferPdfPresentationOptions = buildOfferPdfPresentation(offer),
    authenticityShortSha?: string,
  ): string {
    return this.compiledTemplate(
      this.buildViewModel(offer, lineItems, issuer, buyer, presentation, authenticityShortSha),
    );
  }

  buildViewModel(
    offer: OfferEntity,
    lineItems: OfferLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    presentation: OfferPdfPresentationOptions = buildOfferPdfPresentation(offer),
    authenticityShortSha?: string,
  ): OfferPdfViewModel {
    const lang = presentation.language ?? documentLanguageOf(offer);
    const t = BILLING_MESSAGES.forLanguage(lang);
    const amount = (value: number | string | null | undefined) => formatDocumentAmount(value, lang);
    const paymentTerms = formatPaymentTerms(offer.paymentDueDays, lang);
    const deliveryTerms = formatDeliveryTerms(deliveryTermsFromColumns(offer), lang);
    const note = normalizeDocumentNote(offer.note);

    return {
      lang,
      documentTitle: presentation.documentTitle,
      documentNumberLabel: presentation.documentNumberLabel,
      invoiceNumber: presentation.documentNumber,
      issueDateLabel: presentation.issueDateLabel ?? t('offer.pdf.issueDate'),
      issueDate: formatDocumentDate(presentation.issueDate, lang) ?? '',
      expiresAt: presentation.showExpiresAt ? formatDocumentDate(presentation.expiresAt, lang) : undefined,
      showExpiresAt: presentation.showExpiresAt,
      metaCards: presentation.metaCards ?? [],
      sections: presentation.sections ?? [],
      showDueDate: false,
      showBalanceDue: false,
      statusLabel: documentEnumLabel(lang, 'offer.status', offer.status),
      currency: offer.currency,
      issuer: this.buildIssuerAddress(issuer, lang),
      buyer: this.buildBuyerAddress(buyer, offer, lang),
      lineItems: lineItems.map((line) => ({
        position: line.position + 1,
        description: [line.description, ...describeOfferStartPrices(line, offer.currency, amount, t)].join('. '),
        quantity: amount(line.quantity),
        unitPriceNet: amount(line.unitPriceNet),
        taxRate: amount(line.taxRate),
        lineNet: amount(line.lineNet),
        lineTax: amount(line.lineTax),
        lineGross: amount(line.lineGross),
      })),
      subtotalNet: amount(offer.subtotalNet),
      taxTotal: amount(offer.taxTotal),
      totalGross: amount(offer.totalGross),
      balanceDue: amount(0),
      taxNote: localizeTaxNote(offer.taxNote, lang)?.trim() || undefined,
      taxModeLabel: documentEnumLabel(lang, 'terms.taxMode', offer.taxMode) || undefined,
      ...(paymentTerms ? { paymentTerms } : {}),
      ...(deliveryTerms ? { deliveryTerms } : {}),
      showDocumentTerms: Boolean(paymentTerms || deliveryTerms),
      ...(note ? { note } : {}),
      ...(authenticityShortSha ? { authenticityShortSha } : {}),
      branding: this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING,
    };
  }

  private buildIssuerAddress(issuer: BillingIssuerConfig, language: OutputLanguage): OfferPdfViewModel['issuer'] {
    const countryLine = resolveCountryDisplayName(issuer.country, language);
    const lines = [
      `${issuer.addressLine1}`,
      issuer.addressLine2 ?? '',
      `${issuer.postalCode} ${issuer.city}`,
      countryLine ?? '',
    ].filter((line) => line.trim().length > 0);

    return {
      name: issuer.name,
      lines,
      vatId: issuer.vatId?.trim() || undefined,
      email: issuer.email?.trim() || undefined,
    };
  }

  private buildBuyerAddress(
    buyer: CustomerProfileEntity,
    offer: OfferEntity,
    language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  ): OfferPdfViewModel['buyer'] {
    const name =
      buyer.company?.trim() ||
      [buyer.firstName, buyer.lastName].filter(Boolean).join(' ').trim() ||
      BILLING_MESSAGES.translate(language, 'common.customerFallbackName');
    const countryLine = resolveCountryDisplayName(buyer.country, language);
    const lines = [
      `${buyer.addressLine1}`,
      buyer.addressLine2 ?? '',
      `${buyer.postalCode} ${buyer.city}`,
      countryLine ?? '',
    ].filter((line) => line.trim().length > 0);

    return {
      name,
      lines,
      vatId: offer.buyerVatId?.trim() || buyer.vatId?.trim() || undefined,
      email: buyer.email?.trim() || undefined,
    };
  }
}

export function mapOfferLinesToInvoiceLineItems(
  offerId: string,
  lines: OfferLineItemEntity[],
): InvoiceLineItemEntity[] {
  return lines.map(
    (line) =>
      ({
        id: line.id,
        invoiceId: offerId,
        position: line.position,
        description: line.description,
        quantity: line.quantity,
        unitPriceNet: line.unitPriceNet,
        taxCategory: line.taxCategory,
        taxRate: line.taxRate,
        lineNet: line.lineNet,
        lineTax: line.lineTax,
        lineGross: line.lineGross,
      }) as InvoiceLineItemEntity,
  );
}

export function mapOfferToInvoiceDocument(offer: OfferEntity): InvoiceEntity {
  return {
    id: offer.id,
    userId: offer.userId,
    status: 'draft',
    currency: offer.currency,
    subtotalNet: offer.subtotalNet,
    taxTotal: offer.taxTotal,
    totalGross: offer.totalGross,
    balanceDue: offer.totalGross,
    taxMode: offer.taxMode,
    taxCountryCode: offer.taxCountryCode,
    taxNote: offer.taxNote,
    language: offer.language ?? null,
    einvoiceTaxCategoryCode: offer.einvoiceTaxCategoryCode,
    resolvedTaxRate: offer.resolvedTaxRate,
    buyerVatId: offer.buyerVatId,
    buyerCountry: offer.buyerCountry,
    buyerCustomerType: offer.buyerCustomerType,
    issuerCountry: offer.issuerCountry,
    issuerIsInEu: offer.issuerIsInEu,
    paymentDueDays: offer.paymentDueDays ?? null,
    deliveryTermsCode: offer.deliveryTermsCode ?? null,
    deliveryTermsPlace: offer.deliveryTermsPlace ?? null,
    deliveryTermsText: offer.deliveryTermsText ?? null,
    invoiceNumber: offer.offerNumber ?? undefined,
    issuedAt: offer.archivedAt ?? undefined,
    createdAt: offer.createdAt,
  } as InvoiceEntity;
}
