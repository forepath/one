import { CUSTOMER_REFERENCES, type CustomerReferencesApi, customerReferencesFromPayload } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Inject,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { DunningOrderGateService } from '../../dunning/services/dunning-order-gate.service';
import { ShippingPreviewQueryDto, type ShippingPreviewDto } from '../../shipping/dto/shipping.dto';
import { ShippingPreviewService } from '../../shipping/services/shipping-preview.service';
import {
  CreateArticleOrderDto,
  DecideArticleOrderDto,
  ListAdminArticleOrdersQueryDto,
  ListArticleOrdersQueryDto,
  ListShopArticlesQueryDto,
  PreviewArticleOrderDto,
  WithdrawArticleOrderDto,
  type ArticleOrderPreviewDto,
  type ArticleOrderResponseDto,
  type ArticleOrdersPageDto,
  type ArticleOrdersSummaryDto,
  type ArticleOrderWithdrawResponseDto,
  type ShopArticleResponseDto,
  type ShopArticlesPageDto,
  type ShopPlanArticlesResponseDto,
} from '../dto/shop.dto';
import { ArticleOrderWithdrawalService } from '../services/article-order-withdrawal.service';
import { ArticleOrdersService } from '../services/article-orders.service';
import { ShopCatalogService } from '../services/shop-catalog.service';

import { requireUserId } from './customer-delivery-addresses.controller';

const UUID = new ParseUUIDPipe({ version: '4' });

/** Customer shop catalog: sellable articles, article presentation of plans, pictures. */
@SignedIn()
@Controller('shop')
export class ShopCatalogController {
  constructor(
    private readonly catalog: ShopCatalogService,
    private readonly shippingPreviews: ShippingPreviewService,
  ) {}

  @RequireScopes('catalog:read')
  @Get('articles')
  async list(@Query() query: ListShopArticlesQueryDto, @Req() req?: RequestWithUser): Promise<ShopArticlesPageDto> {
    return await this.catalog.list(requireUserId(req), {
      limit: query.limit,
      offset: query.offset,
      search: query.search,
    });
  }

  @RequireScopes('catalog:read')
  @Get('articles/:id')
  async get(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<ShopArticleResponseDto> {
    return await this.catalog.get(requireUserId(req), id);
  }

  /** Picture of a customer-visible article (shop article or article of an active plan). */
  @RequireScopes('catalog:read')
  @Get('articles/:id/images/:imageId')
  async image(
    @Param('id', UUID) id: string,
    @Param('imageId', UUID) imageId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { row, buffer } = await this.catalog.readImage(id, imageId);

    // Never rendered inline on the API origin: the console reads it as blob with the detected type.
    res.setHeader('Content-Disposition', 'attachment; filename="picture"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    return new StreamableFile(buffer, { type: row.contentType });
  }

  /** Shipping before ordering: an article together with the cart's goods, or a plan (own data only). */
  @RequireScopes('catalog:read')
  @Get('shipping-preview')
  async shippingPreview(
    @Query() query: ShippingPreviewQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<ShippingPreviewDto> {
    return await this.shippingPreviews.preview(requireUserId(req), query);
  }

  @RequireScopes('catalog:read')
  @Get('plan-articles/:planId')
  async planArticles(
    @Param('planId', UUID) planId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ShopPlanArticlesResponseDto> {
    return await this.catalog.planArticles(requireUserId(req), planId);
  }
}

/** The calling customer's article orders. */
@SignedIn()
@Controller('article-orders')
export class ArticleOrdersController {
  constructor(
    private readonly orders: ArticleOrdersService,
    private readonly dunningOrderGate: DunningOrderGateService,
    private readonly withdrawal: ArticleOrderWithdrawalService,
    @Inject(CUSTOMER_REFERENCES) private readonly customerReferences: CustomerReferencesApi,
  ) {}

  @RequireScopes('orders:write')
  @Post()
  async create(@Body() dto: CreateArticleOrderDto, @Req() req?: RequestWithUser): Promise<ArticleOrderResponseDto> {
    const userId = requireUserId(req);

    await this.dunningOrderGate.assertCustomerMayOrder(userId);
    await this.customerReferences.assertOrderReferenceForCustomer(
      userId,
      customerReferencesFromPayload(dto.customerReferences),
    );

    return await this.orders.place(userId, dto);
  }

  /** Price breakdown of a cart (lines, taxes, gross) in the caller's billing currency; nothing is stored. */
  @RequireScopes('catalog:read')
  @Post('preview')
  async preview(@Body() dto: PreviewArticleOrderDto, @Req() req?: RequestWithUser): Promise<ArticleOrderPreviewDto> {
    return await this.orders.preview(requireUserId(req), dto);
  }

  @RequireScopes('orders:read')
  @Get()
  async list(@Query() query: ListArticleOrdersQueryDto, @Req() req?: RequestWithUser): Promise<ArticleOrdersPageDto> {
    return await this.orders.list(requireUserId(req), query);
  }

  @RequireScopes('orders:read')
  @Get('summary')
  async summary(@Req() req?: RequestWithUser): Promise<ArticleOrdersSummaryDto> {
    return await this.orders.summary(requireUserId(req));
  }

  @RequireScopes('orders:read')
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<ArticleOrderResponseDto> {
    return await this.orders.get(id, requireUserId(req));
  }

  @RequireScopes('orders:write')
  @Post(':id/cancel')
  async cancel(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<ArticleOrderResponseDto> {
    return await this.orders.cancel(id, requireUserId(req));
  }

  /**
   * Statutory withdrawal before fulfilment started (no article taken from stock): unpaid invoice voided, paid one
   * credited and refunded. A contract right: not blocked by dunning.
   */
  @RequireScopes('orders:write')
  @Post(':id/withdraw')
  async withdraw(
    @Param('id', UUID) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ArticleOrderWithdrawResponseDto> {
    const userId = requireUserId(req);

    return await this.withdrawal.withdraw(id, { source: 'customer', customerUserId: userId });
  }
}

/** All article orders of the tenant (administrators and managers). */
@Controller('admin/billing/article-orders')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminArticleOrdersController {
  constructor(
    private readonly orders: ArticleOrdersService,
    private readonly withdrawal: ArticleOrderWithdrawalService,
  ) {}

  @RequireScopes('orders:admin')
  @Get()
  async list(@Query() query: ListAdminArticleOrdersQueryDto): Promise<ArticleOrdersPageDto> {
    return await this.orders.list(undefined, query);
  }

  @RequireScopes('orders:admin')
  @Get('summary')
  async summary(): Promise<ArticleOrdersSummaryDto> {
    return await this.orders.summary();
  }

  @RequireScopes('orders:admin')
  @Get(':id')
  async get(@Param('id', UUID) id: string): Promise<ArticleOrderResponseDto> {
    return await this.orders.get(id);
  }

  @RequireScopes('orders:admin')
  @Post(':id/confirm')
  async confirm(
    @Param('id', UUID) id: string,
    @Body() dto: DecideArticleOrderDto,
    @Req() req?: RequestWithUser,
  ): Promise<ArticleOrderResponseDto> {
    return await this.orders.confirm(id, adminId(req), dto.note);
  }

  /** Backordered order: checks the stock now (instead of waiting for the backorder job) and places it when it fits. */
  @RequireScopes('orders:admin')
  @Post(':id/retry')
  async retry(@Param('id', UUID) id: string): Promise<ArticleOrderResponseDto> {
    await this.orders.retryBackorderNow(id);

    return await this.orders.get(id);
  }

  /** Goods left without a shipment (picked up, handed over): every line withdrawn, the order becomes shipped. */
  @RequireScopes('orders:admin')
  @Post(':id/close')
  async close(
    @Param('id', UUID) id: string,
    @Body() dto: DecideArticleOrderDto,
    @Req() req?: RequestWithUser,
  ): Promise<ArticleOrderResponseDto> {
    return await this.orders.closeWithoutShipment(id, adminId(req), dto.note);
  }

  @RequireScopes('orders:admin')
  @Post(':id/decline')
  async decline(
    @Param('id', UUID) id: string,
    @Body() dto: DecideArticleOrderDto,
    @Req() req?: RequestWithUser,
  ): Promise<ArticleOrderResponseDto> {
    return await this.orders.decline(id, adminId(req), dto.note);
  }

  /** Statutory withdrawal on the customer's behalf (e.g. received by letter), before fulfilment started. */
  @RequireScopes('orders:admin')
  @Post(':id/withdraw')
  async withdraw(
    @Param('id', UUID) id: string,
    @Body() dto: WithdrawArticleOrderDto,
    @Req() req?: RequestWithUser,
  ): Promise<ArticleOrderWithdrawResponseDto> {
    return await this.withdrawal.withdraw(id, { source: 'admin', adminUserId: adminId(req), note: dto.note });
  }
}

function adminId(req?: RequestWithUser): string | undefined {
  return getUserFromRequest(req || ({} as RequestWithUser)).userId ?? undefined;
}
