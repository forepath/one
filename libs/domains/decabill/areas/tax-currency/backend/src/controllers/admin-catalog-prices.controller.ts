import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Controller, Get, Query } from '@nestjs/common';

import { CatalogPricePreviewQueryDto, type CatalogPricePreviewResponseDto } from '../dto/catalog-price-preview.dto';
import { CatalogPriceViewsService } from '../services/catalog-price-views.service';

/**
 * Per-currency catalog prices for the admin editors: what an EUR price costs in other currencies (explicit price of
 * the item if set, otherwise derived from EUR at today's ECB rate; `null` without a rate).
 */
@Controller('admin/billing/catalog-prices')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('catalog:admin')
export class AdminCatalogPricesController {
  constructor(private readonly views: CatalogPriceViewsService) {}

  @Get('preview')
  async preview(@Query() query: CatalogPricePreviewQueryDto): Promise<CatalogPricePreviewResponseDto> {
    return {
      eurAmount: query.eurAmount,
      items: await this.views.preview(query.targetType, query.eurAmount, query.currencies ?? [], query.targetId),
    };
  }
}
