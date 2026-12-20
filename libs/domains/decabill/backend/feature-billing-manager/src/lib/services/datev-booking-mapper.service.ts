import { Injectable } from '@nestjs/common';

import { DatevExportScope, DATEV_BOOKING_ROW_FIELD_COUNT } from '../constants/datev-export.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import { TaxMode } from '../constants/tax-mode.constants';
import type { InvoiceCreditDocumentEntity } from '../entities/invoice-credit-document.entity';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { SupplierInvoiceLineItemEntity } from '../entities/supplier-invoice-line-item.entity';
import type { SupplierInvoiceEntity } from '../entities/supplier-invoice.entity';
import { BILLING_MESSAGES } from '../i18n/billing-messages';
import { SHIPPING_LINE_KIND } from '../shipping/constants/shipping.constants';
import {
  applyDatevDocumentInfo,
  DATEV_DOCUMENT_INFO_CUSTOMER_REFERENCE,
  DATEV_DOCUMENT_INFO_ORDER_REFERENCE,
  datevFreeText,
  formatDatevAmount,
  formatDatevDate,
  truncateDatevText,
} from '../utils/datev-format.util';

import { BillingOutputLanguageService } from './billing-output-language.service';
import type { DatevTenantExportConfig } from './datev-export-config.service';
import { buildCreditNoteNumber } from './e-invoice-document-options';

/**
 * Foreign-currency data of a legacy booking row: the document currency and its rate (units of the document currency
 * per 1 batch currency) at the document date. DATEV gets the amount in the document currency with WKZ Umsatz, Kurs,
 * Basis-Umsatz and WKZ Basis-Umsatz (same columns as the ledger export).
 */
export interface DatevRowFx {
  currency: string;
  rate: number;
}

/** Currency fields shared by all legacy row inputs. */
export interface DatevRowCurrency {
  /** Batch currency (header field "WKZ"); EUR when omitted. */
  baseCurrency?: string;
  /** Set when the document currency differs from the batch currency. */
  fx?: DatevRowFx;
}

export interface DatevBookingRowInput extends DatevRowCurrency {
  amountGross: number;
  debitCredit: 'S' | 'H';
  debtorAccount: number;
  revenueAccount: string;
  buKey: string;
  documentDate: Date;
  documentNumber: string;
  bookingText: string;
  documentLink?: string;
  /** Customer purchase order (customer rows) / our purchase order (supplier rows): Beleginfo 1. */
  externalReference?: string | null;
}

export interface DatevSupplierBookingRowInput extends DatevRowCurrency {
  amountGross: number;
  debitCredit: 'S' | 'H';
  creditorAccount: number;
  expenseAccount: string;
  buKey: string;
  documentDate: Date;
  documentNumber: string;
  bookingText: string;
  documentLink?: string;
  /** Customer purchase order (customer rows) / our purchase order (supplier rows): Beleginfo 1. */
  externalReference?: string | null;
}

@Injectable()
export class DatevBookingMapperService {
  constructor(private readonly outputLanguage: BillingOutputLanguageService) {}

  mapIssuedLineItem(
    params: {
      line: InvoiceLineItemEntity;
      invoice: InvoiceEntity;
      debtorAccount: number;
      config: DatevTenantExportConfig;
      scope: DatevExportScope;
      tenantSlug?: string;
      documentLink?: string;
    } & DatevRowCurrency,
  ): string[] {
    const { revenueAccount, buKey } = this.resolveAccounts(
      params.invoice,
      params.line.taxCategory,
      params.config,
      params.line.lineKind,
    );

    return this.toRow({
      amountGross: Number(params.line.lineGross),
      debitCredit: 'S',
      debtorAccount: params.debtorAccount,
      revenueAccount,
      buKey,
      documentDate: params.invoice.issuedAt ?? params.invoice.createdAt,
      documentNumber: params.invoice.invoiceNumber ?? params.invoice.id,
      bookingText: this.buildBookingText(
        params.line.description,
        params.scope,
        params.tenantSlug,
        params.invoice.buyerVatId,
      ),
      documentLink: params.documentLink,
      externalReference: params.invoice.customerOrderReference,
      baseCurrency: params.baseCurrency,
      fx: params.fx,
    });
  }

  mapVoidedLineItem(
    params: {
      line: InvoiceLineItemEntity;
      invoice: InvoiceEntity;
      debtorAccount: number;
      config: DatevTenantExportConfig;
      scope: DatevExportScope;
      tenantSlug?: string;
      voidedAt: Date;
      documentLink?: string;
    } & DatevRowCurrency,
  ): string[] {
    const { revenueAccount, buKey } = this.resolveAccounts(
      params.invoice,
      params.line.taxCategory,
      params.config,
      params.line.lineKind,
    );
    const creditNoteNumber = params.invoice.invoiceNumber
      ? buildCreditNoteNumber(params.invoice.invoiceNumber)
      : `${params.invoice.id}-CN`;

    return this.toRow({
      amountGross: Number(params.line.lineGross),
      debitCredit: 'H',
      debtorAccount: params.debtorAccount,
      revenueAccount,
      buKey,
      documentDate: params.voidedAt,
      documentNumber: creditNoteNumber,
      bookingText: this.buildBookingText(
        params.line.description,
        params.scope,
        params.tenantSlug,
        params.invoice.buyerVatId,
      ),
      documentLink: params.documentLink,
      externalReference: params.invoice.customerOrderReference,
      baseCurrency: params.baseCurrency,
      fx: params.fx,
    });
  }

  mapPartialCreditDocument(
    params: {
      credit: InvoiceCreditDocumentEntity;
      invoice: InvoiceEntity;
      debtorAccount: number;
      config: DatevTenantExportConfig;
      scope: DatevExportScope;
      tenantSlug?: string;
      documentLink?: string;
    } & DatevRowCurrency,
  ): string[] {
    const { revenueAccount, buKey } = this.resolveAccounts(
      params.invoice,
      params.credit.taxCategory as TaxCategory,
      params.config,
    );
    const bookingText =
      params.credit.description?.trim() ||
      this.text('booking.withdrawalCredit', { number: params.credit.documentNumber });

    return this.toRow({
      amountGross: Number(params.credit.creditGross),
      debitCredit: 'H',
      debtorAccount: params.debtorAccount,
      revenueAccount,
      buKey,
      documentDate: params.credit.withdrawnAt,
      documentNumber: params.credit.documentNumber,
      bookingText: this.buildBookingText(bookingText, params.scope, params.tenantSlug, params.invoice.buyerVatId),
      documentLink: params.documentLink,
      externalReference: params.invoice.customerOrderReference,
      baseCurrency: params.baseCurrency,
      fx: params.fx,
    });
  }

  toRow(input: DatevBookingRowInput): string[] {
    const fields = Array.from({ length: DATEV_BOOKING_ROW_FIELD_COUNT }, () => '');

    this.applyAmount(fields, input);
    fields[1] = input.debitCredit;
    fields[6] = String(input.debtorAccount);
    fields[7] = input.revenueAccount;
    fields[8] = input.buKey;
    fields[9] = formatDatevDate(input.documentDate);
    fields[10] = input.documentNumber;
    fields[13] = datevFreeText(input.bookingText, 60);

    if (input.documentLink) {
      fields[19] = input.documentLink;
    }

    applyDatevDocumentInfo(fields, DATEV_DOCUMENT_INFO_CUSTOMER_REFERENCE, input.externalReference);

    return fields;
  }

  mapIssuedSupplierLineItem(
    params: {
      line: SupplierInvoiceLineItemEntity;
      invoice: SupplierInvoiceEntity;
      creditorAccount: number;
      config: DatevTenantExportConfig;
      scope: DatevExportScope;
      tenantSlug?: string;
      documentLink?: string;
    } & DatevRowCurrency,
  ): string[] {
    const { expenseAccount, buKey } = this.resolveExpenseAccounts(
      params.invoice,
      params.line.taxCategory,
      params.config,
    );
    const documentDate = params.invoice.issueDate
      ? new Date(params.invoice.issueDate)
      : (params.invoice.issuedAt ?? params.invoice.createdAt);

    return this.toSupplierRow({
      amountGross: Number(params.line.lineGross),
      debitCredit: 'H',
      creditorAccount: params.creditorAccount,
      expenseAccount,
      buKey,
      documentDate,
      documentNumber: params.invoice.invoiceNumber ?? params.invoice.id,
      bookingText: this.buildBookingText(
        params.line.description,
        params.scope,
        params.tenantSlug,
        params.invoice.supplierVatId,
      ),
      documentLink: params.documentLink,
      externalReference: params.invoice.ourOrderReference,
      baseCurrency: params.baseCurrency,
      fx: params.fx,
    });
  }

  mapVoidedSupplierLineItem(
    params: {
      line: SupplierInvoiceLineItemEntity;
      invoice: SupplierInvoiceEntity;
      creditorAccount: number;
      config: DatevTenantExportConfig;
      scope: DatevExportScope;
      tenantSlug?: string;
      voidedAt: Date;
      documentLink?: string;
    } & DatevRowCurrency,
  ): string[] {
    const { expenseAccount, buKey } = this.resolveExpenseAccounts(
      params.invoice,
      params.line.taxCategory,
      params.config,
    );
    const creditNoteNumber = params.invoice.invoiceNumber
      ? `${params.invoice.invoiceNumber}-VOID`
      : `${params.invoice.id}-VOID`;

    return this.toSupplierRow({
      amountGross: Number(params.line.lineGross),
      debitCredit: 'S',
      creditorAccount: params.creditorAccount,
      expenseAccount,
      buKey,
      documentDate: params.voidedAt,
      documentNumber: creditNoteNumber,
      bookingText: this.buildBookingText(
        params.line.description,
        params.scope,
        params.tenantSlug,
        params.invoice.supplierVatId,
      ),
      documentLink: params.documentLink,
      externalReference: params.invoice.ourOrderReference,
      baseCurrency: params.baseCurrency,
      fx: params.fx,
    });
  }

  toSupplierRow(input: DatevSupplierBookingRowInput): string[] {
    const fields = Array.from({ length: DATEV_BOOKING_ROW_FIELD_COUNT }, () => '');

    this.applyAmount(fields, input);
    fields[1] = input.debitCredit;
    fields[6] = String(input.creditorAccount);
    fields[7] = input.expenseAccount;
    fields[8] = input.buKey;
    fields[9] = formatDatevDate(input.documentDate);
    fields[10] = input.documentNumber;
    fields[13] = datevFreeText(input.bookingText, 60);

    if (input.documentLink) {
      fields[19] = input.documentLink;
    }

    applyDatevDocumentInfo(fields, DATEV_DOCUMENT_INFO_ORDER_REFERENCE, input.externalReference);

    return fields;
  }

  /**
   * Umsatz and currency columns: in the batch currency, or for foreign-currency documents the document amount with
   * WKZ Umsatz (2), Kurs (3), Basis-Umsatz (4) and WKZ Basis-Umsatz (5), like the ledger export.
   */
  private applyAmount(fields: string[], input: DatevRowCurrency & { amountGross: number }): void {
    const base = (input.baseCurrency || 'EUR').toUpperCase();

    fields[0] = formatDatevAmount(input.amountGross);
    fields[2] = base;

    if (input.fx && input.fx.currency.toUpperCase() !== base && input.fx.rate > 0) {
      fields[2] = input.fx.currency.toUpperCase();
      fields[3] = String(Math.round(input.fx.rate * 1_000_000) / 1_000_000).replace('.', ',');
      fields[4] = formatDatevAmount(Math.round((Math.abs(input.amountGross) / input.fx.rate) * 100) / 100);
      fields[5] = base;
    }
  }

  private resolveExpenseAccounts(
    invoice: SupplierInvoiceEntity,
    taxCategory: TaxCategory | string,
    config: DatevTenantExportConfig,
  ): { expenseAccount: string; buKey: string } {
    const mode = invoice.taxMode;

    if (mode === TaxMode.EU_REVERSE_CHARGE) {
      return { expenseAccount: config.expenseAccountReverseCharge, buKey: config.buKeyReverseCharge };
    }

    if (mode === TaxMode.EU_B2C_OSS || mode === TaxMode.NON_EU_ISSUER_EU_B2C) {
      return { expenseAccount: config.expenseAccountOss, buKey: config.buKeyOss };
    }

    if (
      mode === TaxMode.THIRD_COUNTRY_B2B_NO_VAT ||
      mode === TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT ||
      mode === TaxMode.NON_EU_ISSUER_EU_B2B
    ) {
      return { expenseAccount: config.expenseAccountThirdCountry, buKey: config.buKeyThirdCountry };
    }

    if (taxCategory === TaxCategory.REDUCED) {
      return { expenseAccount: config.expenseAccountReduced, buKey: config.expenseBuKeyReduced || config.buKeyReduced };
    }

    return {
      expenseAccount: config.expenseAccountStandard,
      buKey: config.expenseBuKeyStandard || config.buKeyStandard,
    };
  }

  private resolveAccounts(
    invoice: InvoiceEntity,
    taxCategory: TaxCategory | string,
    config: DatevTenantExportConfig,
    lineKind?: string | null,
  ): { revenueAccount: string; buKey: string } {
    const mode = invoice.taxMode;
    const accounts = this.resolveRegularAccounts(invoice, taxCategory, config);

    // Shipping charges with domestic VAT go to their own revenue account when one is set (same BU key: same VAT).
    if (lineKind === SHIPPING_LINE_KIND && config.revenueAccountShipping && (!mode || mode === TaxMode.DOMESTIC_VAT)) {
      return { ...accounts, revenueAccount: config.revenueAccountShipping };
    }

    return accounts;
  }

  private resolveRegularAccounts(
    invoice: InvoiceEntity,
    taxCategory: TaxCategory | string,
    config: DatevTenantExportConfig,
  ): { revenueAccount: string; buKey: string } {
    const mode = invoice.taxMode;

    if (mode === TaxMode.EU_REVERSE_CHARGE) {
      return { revenueAccount: config.revenueAccountReverseCharge, buKey: config.buKeyReverseCharge };
    }

    if (mode === TaxMode.EU_B2C_OSS || mode === TaxMode.NON_EU_ISSUER_EU_B2C) {
      return { revenueAccount: config.revenueAccountOss, buKey: config.buKeyOss };
    }

    if (
      mode === TaxMode.THIRD_COUNTRY_B2B_NO_VAT ||
      mode === TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT ||
      mode === TaxMode.NON_EU_ISSUER_EU_B2B
    ) {
      return { revenueAccount: config.revenueAccountThirdCountry, buKey: config.buKeyThirdCountry };
    }

    if (taxCategory === TaxCategory.REDUCED) {
      return { revenueAccount: config.revenueAccountReduced, buKey: config.buKeyReduced };
    }

    return { revenueAccount: config.revenueAccountStandard, buKey: config.buKeyStandard };
  }

  /** Generated booking text in the tenant default language (DATEV headers stay German by spec). */
  private text(key: string, params: Record<string, unknown>): string {
    return BILLING_MESSAGES.translate(this.outputLanguage.defaultLanguage(), key, params);
  }

  private buildBookingText(
    description: string,
    scope: DatevExportScope,
    tenantSlug?: string,
    buyerVatId?: string | null,
  ): string {
    const parts: string[] = [];

    if (scope === DatevExportScope.UNIFIED && tenantSlug) {
      parts.push(`[${tenantSlug}]`);
    }

    parts.push(description.trim());

    if (buyerVatId?.trim()) {
      parts.push(this.text('booking.vatId', { vatId: buyerVatId.trim() }));
    }

    return truncateDatevText(parts.filter(Boolean).join(' '), 60);
  }
}
