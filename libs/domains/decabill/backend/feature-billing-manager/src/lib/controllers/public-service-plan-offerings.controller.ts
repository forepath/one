import { Public } from '@forepath/identity/backend';
import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Controller, Get, NotFoundException, ParseIntPipe, Query } from '@nestjs/common';

import { toApiServiceTypeId } from '../constants/service-type-id.constants';
import { mapEffectiveDocumentTermsToResponse } from '../dto/document-terms.dto';
import { PublicServicePlanOfferingDto } from '../dto/public-service-plan-offering.dto';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { InvoiceTaxContextService } from '../services/invoice-tax-context.service';
import { PricingService } from '../services/pricing.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { TaxCalculationService } from '../services/tax-calculation.service';
import { WithdrawalPolicyService } from '../services/withdrawal-policy.service';
import { documentTermsLayerFromFields } from '../utils/document-terms.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { enrichPricingWithTax } from '../utils/pricing-tax.utils';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { normalizeAllowedProviders, resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';
import { normalizeAllowedServerTypes } from '../utils/provider-server-type.utils';
import {
  ignoreProviderPriceUnavailable,
  resolveLowestServerTypePriceMonthly,
} from '../utils/server-type-billing.utils';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

@Controller('public/service-plan-offerings')
@Public()
export class PublicServicePlanOfferingsController {
  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly withdrawalPolicyService: WithdrawalPolicyService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
  ) {}

  /**
   * Single active offering with the lowest customer total price (for "from …" copy). Tie-break: lexicographic plan id.
   */
  @Get('cheapest')
  async getCheapest(
    @Query('serviceTypeId') serviceTypeId?: string,
    @Query('currency') currency?: string,
  ): Promise<PublicServicePlanOfferingDto> {
    const code = this.resolveCurrency(currency);
    const rows = await this.servicePlansRepository.findAllActiveWithServiceType(serviceTypeId);

    if (rows.length === 0) {
      throw new NotFoundException('No active service plan offerings');
    }

    const computeOptions = await this.resolveIssuerComputeOptions();
    const offerings = await Promise.all(rows.map((row) => this.mapToOffering(row, computeOptions, code)));
    // Offerings without a price in the currency are only returned when none has one.
    const priced = offerings.filter((offering) => !offering.priceUnavailable);
    const candidates = priced.length > 0 ? priced : offerings;
    let bestOffering = candidates[0];
    let bestPrice = bestOffering.totalGrossFrom ?? bestOffering.totalGross ?? 0;

    for (let i = 1; i < candidates.length; i++) {
      const offering = candidates[i];
      const price = offering.totalGrossFrom ?? offering.totalGross ?? 0;

      if (price < bestPrice || (price === bestPrice && offering.id < bestOffering.id)) {
        bestPrice = price;
        bestOffering = offering;
      }
    }

    return bestOffering;
  }

  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('serviceTypeId') serviceTypeId?: string,
    @Query('currency') currency?: string,
  ): Promise<PublicServicePlanOfferingDto[]> {
    const code = this.resolveCurrency(currency);
    const rawLimit = limit ?? DEFAULT_LIMIT;
    const take = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : DEFAULT_LIMIT, 1), MAX_LIMIT);
    const rawOffset = offset ?? 0;
    const skip = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0);
    const rows = await this.servicePlansRepository.findActiveWithServiceType(take, skip, serviceTypeId);
    const computeOptions = await this.resolveIssuerComputeOptions();

    return Promise.all(rows.map((row) => this.mapToOffering(row, computeOptions, code)));
  }

  /**
   * Price currency of the response: a known ISO 4217 code from `?currency=` (case-insensitive), otherwise the tenant
   * default customer currency (`BILLING_DEFAULT_CURRENCY`, EUR when unset).
   *
   * @throws BadRequestException for an unknown currency code.
   */
  private resolveCurrency(currency: string | undefined): string {
    if (currency === undefined || currency === null || String(currency).trim() === '') {
      return this.customerCatalogPricing.tenantDefaultCurrency();
    }

    const code = normalizeCurrency(currency);

    if (!isKnownCurrency(code)) {
      throw new BadRequestException(`Unknown currency ${code}`);
    }

    return code;
  }

  private async resolveIssuerComputeOptions() {
    const taxContext = await this.invoiceTaxContextService.resolveIssuerDefault();

    return {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
  }

  private async mapToOffering(
    row: ServicePlanEntity,
    computeOptions: Awaited<ReturnType<PublicServicePlanOfferingsController['resolveIssuerComputeOptions']>>,
    currency: string,
  ): Promise<PublicServicePlanOfferingDto> {
    const taxCategory = resolvePlanTaxCategory(row);
    // Net plan price in the requested currency (explicit, else derived from EUR; EUR unchanged; null without rate).
    const netPrice = await this.customerCatalogPricing.planPrice(row, currency);
    const pricingWithTax = enrichPricingWithTax(
      { ...this.pricingService.calculate(row), totalPrice: netPrice ?? 0 },
      taxCategory,
      this.taxCalculationService,
      computeOptions,
    );
    const allowCustomerServerTypeSelection = row.allowCustomerServerTypeSelection === true;
    const allowedServerTypes = normalizeAllowedServerTypes(row.allowedServerTypes);
    const allowCustomerProviderSelection = row.allowCustomerProviderSelection === true;
    const allowedProviders = normalizeAllowedProviders(row.allowedProviders);
    let totalPriceFrom: number | undefined;
    let totalGrossFrom: number | undefined;

    if (allowCustomerServerTypeSelection && allowedServerTypes.length > 0) {
      const provider =
        resolveServiceTypeAllowedProviders(row.serviceType ?? {})[0] ?? row.serviceType?.provider ?? null;
      const providerDefaults = normalizeStoredProviderDefaults(row.serviceType?.providerDefaults);
      // Display only: an unreadable provider catalog means no "from" price, not a failed catalog page.
      const lowestBase =
        (await resolveLowestServerTypePriceMonthly(
          this.providerServerTypesService,
          provider,
          allowedServerTypes,
          providerDefaults,
        ).catch(ignoreProviderPriceUnavailable)) ?? null;
      const lowestNet =
        lowestBase != null
          ? await this.customerCatalogPricing.deriveAmount(
              this.pricingService.calculate(row, lowestBase).totalPrice,
              currency,
            )
          : null;

      if (lowestNet != null && netPrice != null) {
        const fromPricing = enrichPricingWithTax(
          { ...this.pricingService.calculate(row, lowestBase ?? undefined), totalPrice: lowestNet },
          taxCategory,
          this.taxCalculationService,
          computeOptions,
        );

        totalPriceFrom = fromPricing.totalPrice;
        totalGrossFrom = fromPricing.totalGross;

        if (totalPriceFrom >= pricingWithTax.totalPrice) {
          totalPriceFrom = undefined;
          totalGrossFrom = undefined;
        }
      }
    }

    return {
      id: row.id,
      name: row.name,
      description: row.description ?? null,
      serviceTypeId: toApiServiceTypeId(row.serviceTypeId),
      serviceTypeName: row.serviceType?.name ?? '',
      billingIntervalType: row.billingIntervalType,
      billingIntervalValue: row.billingIntervalValue,
      billInAdvance: row.billInAdvance === true,
      autoRecalculatePriceDaily: row.autoRecalculatePriceDaily === true,
      currency,
      totalPrice: netPrice === null ? null : pricingWithTax.totalPrice,
      totalGross: netPrice === null ? null : pricingWithTax.totalGross,
      taxRate: pricingWithTax.taxRate,
      ...(netPrice === null ? { priceUnavailable: true } : {}),
      ...(totalPriceFrom != null ? { totalPriceFrom } : {}),
      ...(totalGrossFrom != null ? { totalGrossFrom } : {}),
      orderingHighlights: row.orderingHighlights ?? [],
      allowCustomerLocationSelection: row.allowCustomerLocationSelection === true,
      allowCustomerServerTypeSelection,
      allowCustomerOsImageSelection: row.allowCustomerOsImageSelection === true,
      allowCustomerProviderSelection,
      allowedProviders,
      withdrawalPolicy: this.withdrawalPolicyService.buildPolicyInfo({
        disallowStatutoryWithdrawal: row.serviceType?.disallowStatutoryWithdrawal ?? false,
      }),
      effectiveDocumentTerms: mapEffectiveDocumentTermsToResponse(
        this.documentTermsConfig.resolve(documentTermsLayerFromFields(row)),
      ),
    };
  }
}
