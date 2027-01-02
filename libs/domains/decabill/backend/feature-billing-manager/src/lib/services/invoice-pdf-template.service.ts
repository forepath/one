import { localizeTaxNote } from '@decabill/tax-currency-api';
import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from '@forepath/shared/backend';
import { resolveCountryDisplayName } from '@forepath/shared/backend/util-i18n';
import { Injectable, Optional } from '@nestjs/common';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { BILLING_MESSAGES, billingPdfHandlebars } from '../i18n/billing-messages';
import { loadInvoicePdfTemplate } from '../templates/invoice-pdf-template.loader';
import { customerReferenceDisplayRows } from '../utils/customer-reference.utils';
import { normalizeDocumentNote } from '../utils/document-note.utils';
import { deliveryTermsFromColumns, formatDeliveryTerms, formatPaymentTerms } from '../utils/document-terms.utils';
import { buildEpcQrDataUri } from '../utils/epc-qr.util';
import { formatPaymentReference } from '../utils/payment-reference.util';

import {
  type BillingDocumentBranding,
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from './billing-document-branding-config.service';
import type { BillingIssuerConfig } from './billing-issuer-config.service';
import {
  documentEnumLabel,
  documentLanguageOf,
  formatDocumentAmount,
  formatDocumentDate,
  formatServicePeriod,
} from './invoice-pdf-amount.util';
import type { InvoicePdfPresentationOptions } from './invoice-pdf-presentation.util';
import { buildInvoicePdfPresentation } from './invoice-pdf-presentation.util';
import type {
  InvoicePdfAddressView,
  InvoicePdfPaymentDetailsView,
  InvoicePdfViewModel,
} from './invoice-pdf-view.model';

@Injectable()
export class InvoicePdfTemplateService {
  private readonly compiledTemplate = billingPdfHandlebars.compile(loadInvoicePdfTemplate());

  constructor(
    @Optional() private readonly accountingConfig?: AccountingConfigService,
    @Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService,
  ) {}

  buildHtml(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    presentation: InvoicePdfPresentationOptions = buildInvoicePdfPresentation(invoice),
    authenticityShortSha?: string,
  ): string {
    return this.compiledTemplate(
      this.buildViewModel(invoice, lineItems, issuer, buyer, presentation, authenticityShortSha),
    );
  }

  buildViewModel(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: BillingIssuerConfig,
    buyer: CustomerProfileEntity,
    presentation: InvoicePdfPresentationOptions = buildInvoicePdfPresentation(invoice),
    authenticityShortSha?: string,
  ): InvoicePdfViewModel {
    const lang = presentation.language ?? documentLanguageOf(invoice);
    const t = BILLING_MESSAGES.forLanguage(lang);
    const amount = (value: number | string | null | undefined) => formatDocumentAmount(value, lang);
    const date = (value: Date | string | null | undefined) => formatDocumentDate(value, lang);
    const basePaymentDetails = presentation.includePaymentDetails ? this.buildPaymentDetails(issuer) : undefined;
    const paymentDetails =
      basePaymentDetails && invoice.paymentReference && presentation.showBalanceDue
        ? { ...basePaymentDetails, paymentReference: formatPaymentReference(invoice.paymentReference) }
        : basePaymentDetails;
    const servicePeriod = formatServicePeriod(presentation.servicePeriod, lang);
    const epcQrDataUri =
      paymentDetails && presentation.includePaymentQr && presentation.showBalanceDue
        ? buildEpcQrDataUri({
            beneficiaryName: issuer.name,
            iban: issuer.iban,
            bic: issuer.bic,
            currency: invoice.currency,
            amount: invoice.balanceDue,
            remittanceText: presentation.documentNumber,
            // EPC allows either the structured RF reference or free text. RF only pays off with bank reconciliation
            // (accounting); without it payers keep seeing the invoice number, which manual matching relies on.
            creditorReference: this.accountingConfig?.isEnabled() ? (invoice.paymentReference ?? undefined) : undefined,
          })
        : undefined;
    const paymentTerms =
      presentation.paymentTermsText ??
      (presentation.includeDocumentTerms ? formatPaymentTerms(invoice.paymentDueDays, lang) : undefined);
    const deliveryTerms = presentation.includeDocumentTerms
      ? formatDeliveryTerms(deliveryTermsFromColumns(invoice), lang)
      : undefined;
    const note = normalizeDocumentNote(presentation.note);

    return {
      lang,
      documentTitle: presentation.documentTitle,
      documentNumberLabel: presentation.documentNumberLabel,
      invoiceNumber: presentation.documentNumber,
      issueDateLabel: presentation.issueDateLabel ?? t('invoice.pdf.issueDate'),
      issueDate: date(presentation.issueDate) ?? '',
      dueDate: presentation.showDueDate ? date(invoice.dueDate) : undefined,
      referencedInvoiceNumber: presentation.referencedInvoiceNumber,
      referenceCards: customerReferenceDisplayRows(invoice, {
        profileBuyerReference: buyer.buyerReference,
        formatDate: (isoDate) => date(isoDate) ?? isoDate,
        translate: t,
      }),
      showDueDate: presentation.showDueDate,
      showBalanceDue: presentation.showBalanceDue,
      statusLabel: documentEnumLabel(lang, 'invoice.status', invoice.status ?? InvoiceStatus.ISSUED),
      currency: invoice.currency,
      issuer: this.buildIssuerAddress(issuer, lang),
      buyer: this.buildBuyerAddress(buyer, invoice, lang),
      lineItems: lineItems.map((line) => ({
        position: line.position + 1,
        description: line.description,
        quantity: amount(line.quantity),
        unitPriceNet: amount(line.unitPriceNet),
        taxRate: amount(line.taxRate),
        lineNet: amount(line.lineNet),
        lineTax: amount(line.lineTax),
        lineGross: amount(line.lineGross),
      })),
      subtotalNet: amount(invoice.subtotalNet),
      taxTotal: amount(invoice.taxTotal),
      totalGross: amount(invoice.totalGross),
      balanceDue: amount(presentation.showBalanceDue ? invoice.balanceDue : 0),
      taxNote: localizeTaxNote(invoice.taxNote, lang)?.trim() || undefined,
      taxModeLabel: documentEnumLabel(lang, 'terms.taxMode', invoice.taxMode) || undefined,
      ...(paymentDetails ? { paymentDetails } : {}),
      ...(servicePeriod ? { servicePeriodLabel: servicePeriod.label, servicePeriod: servicePeriod.value } : {}),
      ...(paymentTerms ? { paymentTerms } : {}),
      ...(deliveryTerms ? { deliveryTerms } : {}),
      showDocumentTerms: Boolean(paymentTerms || deliveryTerms),
      ...(note ? { note } : {}),
      ...(epcQrDataUri ? { epcQrDataUri } : {}),
      ...(authenticityShortSha ? { authenticityShortSha } : {}),
      branding: this.resolveBranding(presentation.ownLogo !== false),
    };
  }

  resolveBranding(withLogo: boolean): BillingDocumentBranding {
    const branding = this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING;

    return withLogo ? branding : { accentColor: branding.accentColor };
  }

  buildIssuerAddress(
    issuer: BillingIssuerConfig,
    language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  ): InvoicePdfAddressView {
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
      vatId: issuer.vatId,
      email: issuer.email?.trim() || undefined,
    };
  }

  buildBuyerAddress(
    buyer: CustomerProfileEntity,
    invoice?: InvoiceEntity,
    language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  ): InvoicePdfAddressView {
    const name =
      buyer.company?.trim() ||
      [buyer.firstName, buyer.lastName].filter(Boolean).join(' ').trim() ||
      BILLING_MESSAGES.translate(language, 'common.customerFallbackName');
    const lines: string[] = [];

    if (buyer.addressLine1?.trim()) {
      lines.push(buyer.addressLine1.trim());
    }

    if (buyer.addressLine2?.trim()) {
      lines.push(buyer.addressLine2.trim());
    }

    const cityLine = [buyer.postalCode, buyer.city].filter(Boolean).join(' ').trim();

    if (cityLine) {
      lines.push(cityLine);
    }

    const buyerCountry = resolveCountryDisplayName(buyer.country, language);

    if (buyerCountry) {
      lines.push(buyerCountry);
    }

    return {
      name,
      lines,
      vatId: (invoice?.buyerVatId ?? buyer.vatId)?.trim() || undefined,
      email: buyer.email?.trim() || undefined,
    };
  }

  buildPaymentDetails(issuer: BillingIssuerConfig): InvoicePdfPaymentDetailsView | undefined {
    const bank = issuer.bank?.trim();
    const iban = issuer.iban?.trim();
    const bic = issuer.bic?.trim();

    if (!bank && !iban && !bic) {
      return undefined;
    }

    return {
      bank: bank || undefined,
      iban: iban || undefined,
      bic: bic || undefined,
    };
  }
}
