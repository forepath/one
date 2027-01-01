import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { BadRequestException, Body, Controller, Post, Req } from '@nestjs/common';

import { PricingPreviewDto } from '../dto/pricing-preview.dto';
import { TaxPreviewRequestDto } from '../dto/tax-preview.dto';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { PlanPricingPreviewService } from '../services/plan-pricing-preview.service';
import { TaxPreviewService } from '../services/tax-preview.service';
import { canViewInternalPricing, withoutInternalPricing } from '../utils/internal-pricing-visibility.util';

@SignedIn()
@Controller('pricing')
@RequireScopes('catalog:read')
export class PricingController {
  constructor(
    private readonly taxPreviewService: TaxPreviewService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    private readonly planPricingPreview: PlanPricingPreviewService,
  ) {}

  @Post('preview')
  async preview(@Body() dto: PricingPreviewDto, @Req() req?: RequestWithUser) {
    if (!dto.planId) {
      const empty = {
        totalPrice: 0,
        basePrice: 0,
        marginPercent: 0,
        marginFixed: 0,
        taxTotal: 0,
        totalGross: 0,
        taxRate: 0,
        taxCategory: 'standard',
        addonLines: [],
        addonsTotal: 0,
        grandTotal: 0,
        currency: await this.customerCatalogPricing.currencyForRequest(req),
      };

      return canViewInternalPricing(req) ? empty : withoutInternalPricing(empty);
    }

    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const preview = await this.planPricingPreview.preview(userInfo.userId, { ...dto, planId: dto.planId });

    // Base price and margins are internal: customers see the final prices only.
    return canViewInternalPricing(req) ? preview : withoutInternalPricing(preview);
  }

  @Post('tax-preview')
  async taxPreview(@Body() dto: TaxPreviewRequestDto, @Req() req?: RequestWithUser) {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.taxPreviewService.preview({
      userId: userInfo.userId,
      lineItems: dto.lineItems,
    });
  }
}
