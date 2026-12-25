import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';

import { ServicePlanPriceChangeDto, ServicePlanPriceVariantDto } from '../dto/service-plan-prices.dto';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { PlanInfrastructurePriceService, allowedVariantFilter } from '../services/plan-infrastructure-price.service';
import { PricingService } from '../services/pricing.service';
import { ServicePlanPriceRecalcService } from '../services/service-plan-price-recalc.service';

/** Provider prices behind the plans with daily price recalculation (internal: purchase prices and margins). */
@Controller('service-plan-prices')
@RequireScopes('catalog:admin')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class ServicePlanPricesController {
  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly planPrices: PlanInfrastructurePriceService,
    private readonly pricingService: PricingService,
    private readonly priceRecalc: ServicePlanPriceRecalcService,
  ) {}

  /**
   * Dry run of the daily price recalculation with the current provider prices: new prices per plan and the
   * subscriptions whose price would change. Nothing is stored, billed or announced. One plan with `planId` (also
   * before recalculation is switched on), else every plan with recalculation.
   */
  @Get('changes')
  async changes(
    @Query('planId', new ParseUUIDPipe({ version: '4', optional: true })) planId?: string,
  ): Promise<ServicePlanPriceChangeDto[]> {
    const plans = planId
      ? [await this.servicePlansRepository.findByIdOrThrow(planId)]
      : await this.servicePlansRepository.findAutoRecalculatePriceDaily();
    const changes: ServicePlanPriceChangeDto[] = [];

    for (const plan of plans) {
      if (!plan.serviceTypeId) {
        throw new BadRequestException('Plans without a service type have no provider prices');
      }

      const { variants, ...preview } = await this.priceRecalc.previewPlan(plan);

      changes.push({
        ...preview,
        variants: variants.map(({ previous, next, ...variant }) => ({
          ...variant,
          oldBasePrice: previous,
          newBasePrice: next,
        })),
      });
    }

    return changes;
  }

  /** Prices the last run stored for a plan (empty before the first run and without recalculation). */
  @Get(':planId')
  async variants(
    @Param('planId', new ParseUUIDPipe({ version: '4' })) planId: string,
  ): Promise<ServicePlanPriceVariantDto[]> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(planId);
    const isOrderable = allowedVariantFilter(plan, plan.serviceType ?? {});

    return (await this.planPrices.storedVariants(planId)).map((row) => ({
      providerId: row.providerId,
      region: row.region,
      serverType: row.serverType,
      basePrice: Number(row.basePrice),
      periodPrice: this.pricingService.calculate(plan, Number(row.basePrice)).totalPrice,
      providerPrice: row.providerPrice == null ? null : Number(row.providerPrice),
      providerCurrency: row.providerCurrency ?? null,
      isAvailable: row.isAvailable,
      isOrderable: isOrderable(row),
      runDate: row.runDate,
    }));
  }
}
