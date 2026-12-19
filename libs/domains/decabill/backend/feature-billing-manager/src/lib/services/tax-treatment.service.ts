import { FALLBACK_OUTPUT_LANGUAGE, OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { CustomerType } from '../constants/customer-type.constants';
import { isEuMemberState, normalizeVatCountryCode } from '../constants/eu-member-states.constants';
import { EinvoiceTaxCategoryCode, TaxMode } from '../constants/tax-mode.constants';
import { VatIdValidationStatus } from '../constants/vat-id-validation.constants';
import { BILLING_MESSAGES } from '../i18n/billing-messages';

export interface TaxTreatmentContext {
  issuerCountry: string;
  customerCountry?: string | null;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus | null;
  /** When true, EU B2C cross-border uses destination rates (OSS). */
  ossDestinationApplies: boolean;
  /** When true, non_eu_issuer_eu_b2b charges customer-country VAT. */
  forceChargeNonEuIssuerEuB2b?: boolean;
  /** Language of the invoice note (the document's output language); English by default. */
  language?: OutputLanguage;
}

export interface TaxTreatmentResult {
  taxMode: TaxMode;
  taxCountryCode: string;
  chargeVat: boolean;
  einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode;
  invoiceNoteKey: string;
  invoiceNote: string;
  issuerIsInEu: boolean;
}

/** Treatments that print a tax note (catalog `terms.taxNote.<key>`); domestic VAT prints none. */
export const TAX_NOTE_KEYS = [
  'eu_reverse_charge',
  'eu_b2c_oss',
  'third_country_b2b_no_vat',
  'third_country_b2c_no_domestic_vat',
  'non_eu_issuer_eu_b2b',
  'non_eu_issuer_eu_b2c',
  'non_eu_issuer_eu_b2b_charged',
] as const;

/** Tax note sentence of a treatment in a language ('' for treatments without a note). */
export function taxNoteText(noteKey: string, language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE): string {
  return (TAX_NOTE_KEYS as readonly string[]).includes(noteKey)
    ? BILLING_MESSAGES.translate(language, `terms.taxNote.${noteKey}`)
    : '';
}

/**
 * The tax note of a document in its language: a generated treatment sentence (in any language) is replaced by the same
 * sentence in `language`; any other note is kept as typed. Documents snapshot the result when they are issued.
 */
export function localizeTaxNote(note: string | null | undefined, language: OutputLanguage): string | null {
  const trimmed = note?.trim();

  if (!trimmed) {
    return note ?? null;
  }

  for (const key of TAX_NOTE_KEYS) {
    if (OUTPUT_LANGUAGES.some((candidate) => taxNoteText(key, candidate) === trimmed)) {
      return taxNoteText(key, language);
    }
  }

  return note ?? null;
}

@Injectable()
export class TaxTreatmentService {
  resolve(context: TaxTreatmentContext): TaxTreatmentResult {
    const language = context.language ?? FALLBACK_OUTPUT_LANGUAGE;
    const issuerCountry = normalizeVatCountryCode(context.issuerCountry) ?? 'DE';
    const customerCountry = normalizeVatCountryCode(context.customerCountry);
    const issuerIsInEu = isEuMemberState(issuerCountry);
    const customerIsInEu = isEuMemberState(customerCountry);
    const customerType = this.resolveCustomerType(context);
    const isBusiness = customerType === CustomerType.BUSINESS;
    const vatValid = Boolean(context.vatId?.trim()) && context.vatIdValidationStatus === VatIdValidationStatus.VALID;
    const reverseChargeEligible = isBusiness && vatValid;

    if (!customerCountry) {
      return this.result(language, {
        taxMode: TaxMode.DOMESTIC_VAT,
        taxCountryCode: issuerCountry,
        chargeVat: true,
        einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
        invoiceNoteKey: 'domestic_vat',
        issuerIsInEu,
      });
    }

    const sameCountry = customerCountry === issuerCountry;

    if (issuerIsInEu) {
      if (sameCountry) {
        return this.result(language, {
          taxMode: TaxMode.DOMESTIC_VAT,
          taxCountryCode: issuerCountry,
          chargeVat: true,
          einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
          invoiceNoteKey: 'domestic_vat',
          issuerIsInEu,
        });
      }

      if (customerIsInEu) {
        if (reverseChargeEligible) {
          return this.result(language, {
            taxMode: TaxMode.EU_REVERSE_CHARGE,
            taxCountryCode: customerCountry,
            chargeVat: false,
            einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.REVERSE_CHARGE,
            invoiceNoteKey: 'eu_reverse_charge',
            issuerIsInEu,
          });
        }

        if (context.ossDestinationApplies) {
          return this.result(language, {
            taxMode: TaxMode.EU_B2C_OSS,
            taxCountryCode: customerCountry,
            chargeVat: true,
            einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
            invoiceNoteKey: 'eu_b2c_oss',
            issuerIsInEu,
          });
        }

        // Under OSS threshold: home-country VAT for cross-border EU B2C / non-RC.
        return this.result(language, {
          taxMode: TaxMode.DOMESTIC_VAT,
          taxCountryCode: issuerCountry,
          chargeVat: true,
          einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
          invoiceNoteKey: 'domestic_vat',
          issuerIsInEu,
        });
      }

      if (isBusiness) {
        return this.result(language, {
          taxMode: TaxMode.THIRD_COUNTRY_B2B_NO_VAT,
          taxCountryCode: customerCountry,
          chargeVat: false,
          einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.OUTSIDE_SCOPE,
          invoiceNoteKey: 'third_country_b2b_no_vat',
          issuerIsInEu,
        });
      }

      return this.result(language, {
        taxMode: TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT,
        taxCountryCode: customerCountry,
        chargeVat: false,
        einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.OUTSIDE_SCOPE,
        invoiceNoteKey: 'third_country_b2c_no_domestic_vat',
        issuerIsInEu,
      });
    }

    // Non-EU issuer
    if (customerIsInEu) {
      if (isBusiness) {
        if (context.forceChargeNonEuIssuerEuB2b) {
          return this.result(language, {
            taxMode: TaxMode.NON_EU_ISSUER_EU_B2B,
            taxCountryCode: customerCountry,
            chargeVat: true,
            einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
            invoiceNoteKey: 'non_eu_issuer_eu_b2b_charged',
            issuerIsInEu,
          });
        }

        return this.result(language, {
          taxMode: TaxMode.NON_EU_ISSUER_EU_B2B,
          taxCountryCode: customerCountry,
          chargeVat: false,
          einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.OUTSIDE_SCOPE,
          invoiceNoteKey: 'non_eu_issuer_eu_b2b',
          issuerIsInEu,
        });
      }

      return this.result(language, {
        taxMode: TaxMode.NON_EU_ISSUER_EU_B2C,
        taxCountryCode: customerCountry,
        chargeVat: true,
        einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.STANDARD,
        invoiceNoteKey: 'non_eu_issuer_eu_b2c',
        issuerIsInEu,
      });
    }

    if (isBusiness) {
      return this.result(language, {
        taxMode: TaxMode.THIRD_COUNTRY_B2B_NO_VAT,
        taxCountryCode: customerCountry,
        chargeVat: false,
        einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.OUTSIDE_SCOPE,
        invoiceNoteKey: 'third_country_b2b_no_vat',
        issuerIsInEu,
      });
    }

    return this.result(language, {
      taxMode: TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT,
      taxCountryCode: customerCountry,
      chargeVat: false,
      einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode.OUTSIDE_SCOPE,
      invoiceNoteKey: 'third_country_b2c_no_domestic_vat',
      issuerIsInEu,
    });
  }

  isReverseChargeEligible(
    context: Pick<TaxTreatmentContext, 'customerType' | 'vatId' | 'vatIdValidationStatus'>,
  ): boolean {
    const customerType = this.resolveCustomerType(context);

    return (
      customerType === CustomerType.BUSINESS &&
      Boolean(context.vatId?.trim()) &&
      context.vatIdValidationStatus === VatIdValidationStatus.VALID
    );
  }

  private resolveCustomerType(context: Pick<TaxTreatmentContext, 'customerType'>): CustomerType {
    if (context.customerType === CustomerType.BUSINESS || context.customerType === CustomerType.CONSUMER) {
      return context.customerType;
    }

    return CustomerType.CONSUMER;
  }

  private result(
    language: OutputLanguage,
    partial: Omit<TaxTreatmentResult, 'invoiceNote'> & { invoiceNoteKey: string },
  ): TaxTreatmentResult {
    return {
      ...partial,
      invoiceNote: taxNoteText(partial.invoiceNoteKey, language),
    };
  }
}
