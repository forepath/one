import {
  BUYER_PROFILES,
  type BuyerProfilesApi,
  normalizeVatId,
  type ResolvedInvoiceTaxContext,
  type TaxContextApi,
  TaxMode,
} from '@decabill/tax-currency-api';
import { ISSUER, type IssuerApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';

import { OssThresholdService } from './oss-threshold.service';
import { TaxTreatmentService } from './tax-treatment.service';

@Injectable()
export class InvoiceTaxContextService implements TaxContextApi {
  constructor(
    @Inject(BUYER_PROFILES) private readonly buyers: BuyerProfilesApi,
    @Inject(ISSUER) private readonly issuer: IssuerApi,
    private readonly taxTreatmentService: TaxTreatmentService,
    private readonly ossThresholdService: OssThresholdService,
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  async resolveForUser(userId: string): Promise<ResolvedInvoiceTaxContext> {
    const profile = await this.buyers.findBuyer(userId);
    const issuerCountry = this.issuer.getCountry();
    const forceChargeNonEuIssuerEuB2b = this.settings.chargeVatAsNonEuIssuer;
    const oss = await this.ossThresholdService.getDecision();
    const buyerCountry = profile?.country ?? null;
    const buyerCustomerType = profile?.customerType ?? null;
    const buyerVatId = normalizeVatId(profile?.vatId ?? null);
    const treatment = this.taxTreatmentService.resolve({
      issuerCountry,
      customerCountry: buyerCountry,
      customerType: buyerCustomerType,
      vatId: buyerVatId,
      vatIdValidationStatus: profile?.vatIdValidationStatus,
      ossDestinationApplies: oss.ossDestinationApplies,
      forceChargeNonEuIssuerEuB2b,
    });
    const isEuCrossBorderNonReverseCharge =
      treatment.issuerIsInEu &&
      Boolean(buyerCountry) &&
      buyerCountry?.toUpperCase() !== issuerCountry &&
      treatment.taxMode !== TaxMode.EU_REVERSE_CHARGE &&
      treatment.taxMode !== TaxMode.THIRD_COUNTRY_B2B_NO_VAT &&
      treatment.taxMode !== TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT &&
      treatment.taxMode !== TaxMode.NON_EU_ISSUER_EU_B2B &&
      treatment.taxMode !== TaxMode.NON_EU_ISSUER_EU_B2C &&
      (treatment.taxMode === TaxMode.EU_B2C_OSS || treatment.taxMode === TaxMode.DOMESTIC_VAT);

    return {
      treatment,
      forceChargeNonEuIssuerEuB2b,
      buyerVatId,
      buyerCountry,
      buyerCustomerType,
      issuerCountry,
      countsTowardOssLedger: isEuCrossBorderNonReverseCharge,
    };
  }

  /** Issuer domestic VAT context (catalogue / admin estimates without a customer). */
  async resolveIssuerDefault(): Promise<ResolvedInvoiceTaxContext> {
    const issuerCountry = this.issuer.getCountry();
    const forceChargeNonEuIssuerEuB2b = this.settings.chargeVatAsNonEuIssuer;
    const treatment = this.taxTreatmentService.resolve({
      issuerCountry,
      customerCountry: issuerCountry,
      customerType: 'consumer',
      vatId: null,
      vatIdValidationStatus: null,
      ossDestinationApplies: false,
      forceChargeNonEuIssuerEuB2b,
    });

    return {
      treatment,
      forceChargeNonEuIssuerEuB2b,
      buyerVatId: null,
      buyerCountry: issuerCountry,
      buyerCustomerType: 'consumer',
      issuerCountry,
      countsTowardOssLedger: false,
    };
  }
}
