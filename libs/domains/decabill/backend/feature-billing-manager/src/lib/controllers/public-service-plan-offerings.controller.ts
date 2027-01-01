import { Public } from '@forepath/identity/backend';
import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Controller, Get, NotFoundException, Optional, ParseIntPipe, Query } from '@nestjs/common';

import {
  CustomerCloudAccountMode,
  normalizeCustomerCloudAccountMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import { toApiServiceTypeId } from '../constants/service-type-id.constants';
import { mapEffectiveDocumentTermsToResponse } from '../dto/document-terms.dto';
import { PublicServicePlanOfferingDto } from '../dto/public-service-plan-offering.dto';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { InvoiceTaxContextService } from '../services/invoice-tax-context.service';
import { PlanInfrastructurePriceService } from '../services/plan-infrastructure-price.service';
import { PricingService } from '../services/pricing.service';
import { NO_START_RATES, StartRatesService } from '../services/start-rates.service';
import { TaxCalculationService } from '../services/tax-calculation.service';
import { WithdrawalPolicyService } from '../services/withdrawal-policy.service';
import { documentTermsLayerFromFields } from '../utils/document-terms.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { enrichPricingWithTax } from '../utils/pricing-tax.utils';
import { isPlanOrderable, isProviderUsable } from '../utils/provider-availability.utils';
import { normalizeAllowedProviders } from '../utils/provider-selection.utils';
import { ignoreProviderPriceUnavailable } from '../utils/server-type-billing.utils';
import { serviceKindOf } from '../utils/service-kind.utils';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

@Controller('public/service-plan-offerings')
@Public({ reason: 'The website shows the plans', protectedBy: 'only published plans' })
export class PublicServicePlanOfferingsController {
  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly withdrawalPolicyService: WithdrawalPolicyService,
    private readonly planPrices: PlanInfrastructurePriceService,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    @Optional() private readonly startRates?: StartRatesService,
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
    const rows = await this.offeredPlans(serviceTypeId);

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
    // Plans whose providers have no credentials are left out before paging.
    const rows = (await this.offeredPlans(serviceTypeId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(skip, skip + take);
    const computeOptions = await this.resolveIssuerComputeOptions();

    return Promise.all(rows.map((row) => this.mapToOffering(row, computeOptions, code)));
  }

  /** Orderable plans. Domains are priced by their ending, so they only appear when their service type is asked for. */
  private async offeredPlans(serviceTypeId?: string): Promise<ServicePlanEntity[]> {
    return (await this.servicePlansRepository.findAllActiveWithServiceType(serviceTypeId)).filter(
      (row) =>
        isPlanOrderable(row, row.serviceType) && (!!serviceTypeId || serviceKindOf(row.serviceType) !== 'domain'),
    );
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
    const allowCustomerProviderSelection = row.allowCustomerProviderSelection === true;
    const allowedProviders = normalizeAllowedProviders(row.allowedProviders).filter(
      (providerId) =>
        isProviderUsable(providerId, row.serviceType ?? {}) ||
        normalizeCustomerCloudAccountMode(row.customerCloudAccountMode) !== CustomerCloudAccountMode.PROHIBITED,
    );
    let totalPriceFrom: number | undefined;
    let totalGrossFrom: number | undefined;
    // Display only: an unreadable provider catalog means no "from" price, not a failed catalog page.
    const lowestBase = (await this.planPrices.lowestBase(row).catch(ignoreProviderPriceUnavailable)) ?? null;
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

    const start = (await this.startRates?.plan(row, { currency, allowMissing: true })) ?? NO_START_RATES;
    const grossOf = (net: number) =>
      this.taxCalculationService.computeLines(
        [{ description: row.name, quantity: 1, unitPriceNet: net, taxCategory }],
        computeOptions,
      ).totalGross;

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
      ...(start.setupNet !== null ? { setupNet: start.setupNet, setupGross: grossOf(start.setupNet) } : {}),
      ...(start.firstPeriodNet !== null
        ? { firstPrice: start.firstPeriodNet, firstPriceGross: grossOf(start.firstPeriodNet) }
        : {}),
      ...(totalPriceFrom != null ? { totalPriceFrom } : {}),
      ...(totalGrossFrom != null ? { totalGrossFrom } : {}),
      orderingHighlights: row.orderingHighlights ?? [],
      allowCustomerLocationSelection: row.allowCustomerLocationSelection === true,
      allowCustomerServerTypeSelection,
      allowCustomerOsImageSelection: row.allowCustomerOsImageSelection === true,
      serviceKind: serviceKindOf(row.serviceType),
      allowCustomerProviderSelection,
      allowedProviders,
      withdrawalPolicy: this.withdrawalPolicyService.buildPolicyInfo(
        { disallowStatutoryWithdrawal: row.serviceType?.disallowStatutoryWithdrawal ?? false },
        row.billingIntervalType,
      ),
      effectiveDocumentTerms: mapEffectiveDocumentTermsToResponse(
        this.documentTermsConfig.resolve(documentTermsLayerFromFields(row)),
      ),
    };
  }
}
