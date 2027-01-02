import {
  EinvoiceTaxCategoryCode,
  isEuMemberState,
  normalizeVatCountryCode,
  TaxMode,
  type TaxNoteLanguage,
  taxNoteText,
  type TaxTreatmentResult,
  VatIdValidationStatus,
} from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';

import type { TaxTreatmentContext } from '../types/tax-treatment.types';

@Injectable()
export class TaxTreatmentService {
  resolve(context: TaxTreatmentContext): TaxTreatmentResult {
    const language = context.language;
    const issuerCountry = normalizeVatCountryCode(context.issuerCountry) ?? 'DE';
    const customerCountry = normalizeVatCountryCode(context.customerCountry);
    const issuerIsInEu = isEuMemberState(issuerCountry);
    const customerIsInEu = isEuMemberState(customerCountry);
    const isBusiness = context.customerType === 'business';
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

  private result(
    language: TaxNoteLanguage | undefined,
    partial: Omit<TaxTreatmentResult, 'invoiceNote'> & { invoiceNoteKey: string },
  ): TaxTreatmentResult {
    return {
      ...partial,
      invoiceNote: taxNoteText(partial.invoiceNoteKey, language),
    };
  }
}
