import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import { DunningOrderGateService } from '../../dunning/services/dunning-order-gate.service';
import { getUserFromRequest, type RequestWithUser } from '../../utils/billing-access.utils';
import {
  CreateArticleOrderDto,
  DecideArticleOrderDto,
  ListArticleOrdersQueryDto,
  ListShopArticlesQueryDto,
  PreviewArticleOrderDto,
  type ArticleOrderPreviewDto,
  type ArticleOrderResponseDto,
  type ArticleOrdersPageDto,
  type ArticleOrdersSummaryDto,
  type ShopArticleResponseDto,
  type ShopArticlesPageDto,
  type ShopPlanArticlesResponseDto,
} from '../dto/shop.dto';
import { ArticleOrdersService } from '../services/article-orders.service';
import { ShopCatalogService } from '../services/shop-catalog.service';

import { requireUserId } from './customer-delivery-addresses.controller';

const UUID = new ParseUUIDPipe({ version: '4' });

/** Customer shop catalog: sellable articles, article presentation of plans, pictures. */
@Controller('shop')
export class ShopCatalogController {
  constructor(private readonly catalog: ShopCatalogService) {}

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
@Controller('article-orders')
export class ArticleOrdersController {
  constructor(
    private readonly orders: ArticleOrdersService,
    private readonly dunningOrderGate: DunningOrderGateService,
  ) {}

  @RequireScopes('orders:write')
  @Post()
  async create(@Body() dto: CreateArticleOrderDto, @Req() req?: RequestWithUser): Promise<ArticleOrderResponseDto> {
    const userId = requireUserId(req);

    await this.dunningOrderGate.assertCustomerMayOrder(userId);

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
}

/** All article orders of the tenant (administrators and managers). */
@Controller('admin/billing/article-orders')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminArticleOrdersController {
  constructor(private readonly orders: ArticleOrdersService) {}

  @RequireScopes('orders:admin')
  @Get()
  async list(@Query() query: ListArticleOrdersQueryDto): Promise<ArticleOrdersPageDto> {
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
}

function adminId(req?: RequestWithUser): string | undefined {
  return getUserFromRequest(req || ({} as RequestWithUser)).userId ?? undefined;
}
