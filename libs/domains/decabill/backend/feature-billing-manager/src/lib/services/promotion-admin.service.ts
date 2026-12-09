import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import {
  ARTICLE_PROMOTION_ADVANTAGE_TYPES,
  PromotionAdvantageType,
  PromotionProductScope,
  PromotionSubscriptionEligibility,
  type FixedAmountAdvantageConfig,
} from '../constants/promotion.constants';
import type {
  AdminPromotionResponseDto,
  CreateAdminPromotionDto,
  PaginatedAdminPromotionsResponseDto,
  PaginatedPromotionRedemptionsResponseDto,
  UpdateAdminPromotionDto,
} from '../dto/promotion.dto';
import type { PromotionEntity } from '../entities/promotion.entity';
import { InventoryArticlesRepository } from '../inventory/repositories/inventory-articles.repository';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { PromotionsRepository } from '../repositories/promotions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { resolvePlanScope, validateAdvantageConfig } from '../utils/promotion-advantage.util';

import { CatalogPriceViewsService, type CatalogPriceViews } from './catalog-price-views.service';
import { PromotionRedemptionService } from './promotion-redemption.service';

@Injectable()
export class PromotionAdminService {
  constructor(
    private readonly promotionsRepository: PromotionsRepository,
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly promotionRedemptionService: PromotionRedemptionService,
    private readonly catalogPriceViews: CatalogPriceViewsService,
    private readonly inventoryArticlesRepository: InventoryArticlesRepository,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  async list(limit: number, offset: number, search?: string): Promise<PaginatedAdminPromotionsResponseDto> {
    const { items, total } = await this.promotionsRepository.findAll(limit, offset, search);
    const views = await this.priceViews(items);

    return {
      items: await Promise.all(items.map((item) => this.mapPromotion(item, views.get(item.id)))),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<AdminPromotionResponseDto> {
    const promotion = await this.promotionsRepository.findByIdOrThrow(id);

    return await this.mapPromotion(promotion);
  }

  async create(dto: CreateAdminPromotionDto): Promise<AdminPromotionResponseDto> {
    this.validateDto(dto);

    const scopes = await this.resolveScopes(dto);
    const promotion = await this.promotionsRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      redeemableFrom: new Date(dto.redeemableFrom),
      redeemableTo: new Date(dto.redeemableTo),
      maxTotalRedemptions: dto.maxTotalRedemptions,
      maxPerUserRedemptions: dto.maxPerUserRedemptions,
      isActive: dto.isActive,
      advantageType: dto.advantageType,
      advantageConfig: dto.advantageConfig,
      ...scopes,
      subscriptionEligibility: dto.subscriptionEligibility ?? PromotionSubscriptionEligibility.BOTH,
    });

    await this.savePrices(promotion.id, dto);
    this.notifications?.publishPromotion('promotion.created', promotion);

    return await this.mapPromotion(promotion);
  }

  async update(id: string, dto: UpdateAdminPromotionDto): Promise<AdminPromotionResponseDto> {
    this.validateDto(dto);

    // Clients that predate the scopes (no scope fields at all) keep the stored scopes instead of resetting them.
    const existing = await this.promotionsRepository.findByIdOrThrow(id);
    const scopes = await this.resolveScopes({
      ...dto,
      ...(dto.planScope === undefined && dto.applicablePlanIds === undefined
        ? { planScope: existing.planScope, applicablePlanIds: existing.applicablePlanIds ?? undefined }
        : {}),
      ...(dto.articleScope === undefined && dto.applicableArticleIds === undefined
        ? { articleScope: existing.articleScope, applicableArticleIds: existing.applicableArticleIds ?? undefined }
        : {}),
    });
    const promotion = await this.promotionsRepository.update(id, {
      code: dto.code,
      name: dto.name,
      description: dto.description,
      redeemableFrom: new Date(dto.redeemableFrom),
      redeemableTo: new Date(dto.redeemableTo),
      maxTotalRedemptions: dto.maxTotalRedemptions,
      maxPerUserRedemptions: dto.maxPerUserRedemptions,
      isActive: dto.isActive,
      advantageType: dto.advantageType,
      advantageConfig: dto.advantageConfig,
      ...scopes,
      subscriptionEligibility: dto.subscriptionEligibility,
    });

    await this.savePrices(promotion.id, dto);
    this.notifications?.publishPromotion('promotion.updated', promotion);

    return await this.mapPromotion(promotion);
  }

  async deactivate(id: string): Promise<AdminPromotionResponseDto> {
    const promotion = await this.promotionsRepository.update(id, { isActive: false });

    this.notifications?.publishPromotion('promotion.deactivated', promotion);

    return await this.mapPromotion(promotion);
  }

  async listRedemptions(
    promotionId: string,
    limit: number,
    offset: number,
  ): Promise<PaginatedPromotionRedemptionsResponseDto> {
    await this.promotionsRepository.findByIdOrThrow(promotionId);
    const { items, total } = await this.promotionRedemptionsRepository.findByPromotion(promotionId, limit, offset);

    return {
      items: await Promise.all(items.map((item) => this.promotionRedemptionService.mapRedemptionEntity(item))),
      total,
      limit,
      offset,
    };
  }

  private validateDto(dto: CreateAdminPromotionDto): void {
    if (new Date(dto.redeemableFrom) >= new Date(dto.redeemableTo)) {
      throw new BadRequestException('Redeemable from must be before redeemable to');
    }

    if (dto.maxPerUserRedemptions < 1) {
      throw new BadRequestException('Max per user redemptions must be at least 1');
    }

    validateAdvantageConfig(dto.advantageType, dto.advantageConfig);

    if (dto.advantageType !== PromotionAdvantageType.FIXED_AMOUNT_NET && (dto.prices?.length ?? 0) > 0) {
      throw new BadRequestException('Prices in other currencies are only possible for fixed-amount promotions');
    }

    this.catalogPriceViews.validateInput(CatalogPriceTargetType.PROMOTION, dto.prices);
  }

  /** Fixed amounts: replaces the explicit currency amounts when sent; other advantage types keep none. */
  private async savePrices(promotionId: string, dto: CreateAdminPromotionDto): Promise<void> {
    if (dto.advantageType !== PromotionAdvantageType.FIXED_AMOUNT_NET) {
      await this.catalogPriceViews.deleteForTargets(CatalogPriceTargetType.PROMOTION, [promotionId]);

      return;
    }

    await this.catalogPriceViews.save(CatalogPriceTargetType.PROMOTION, promotionId, dto.prices);
  }

  /** Explicit currency amounts and effective amount per relevant currency of fixed-amount promotions. */
  private async priceViews(promotions: PromotionEntity[]): Promise<Map<string, CatalogPriceViews>> {
    return await this.catalogPriceViews.forTargets(
      CatalogPriceTargetType.PROMOTION,
      promotions.map((promotion) => ({
        targetId: promotion.id,
        eurAmount:
          promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET
            ? Number((promotion.advantageConfig as FixedAmountAdvantageConfig).amountNet)
            : null,
      })),
    );
  }

  /**
   * Plan and article scope of a create / update request. Without `planScope` (older clients) it follows the plan list:
   * none or empty = all plans, else the selected ones. `selected` needs at least one existing plan / article; other
   * scopes store no list. Free days and free billing periods are plan-only (article scope must be none).
   */
  private async resolveScopes(dto: CreateAdminPromotionDto): Promise<{
    planScope: PromotionProductScope;
    applicablePlanIds: string[] | null;
    articleScope: PromotionProductScope;
    applicableArticleIds: string[] | null;
  }> {
    const planIds = uniqueIds(dto.applicablePlanIds);
    const articleIds = uniqueIds(dto.applicableArticleIds);
    const planScope =
      dto.planScope ?? (planIds.length > 0 ? PromotionProductScope.SELECTED : PromotionProductScope.ALL);
    const articleScope = dto.articleScope ?? PromotionProductScope.NONE;

    if (planScope === PromotionProductScope.SELECTED && planIds.length === 0) {
      throw new BadRequestException('Select at least one plan or choose another plan scope');
    }

    if (articleScope === PromotionProductScope.SELECTED && articleIds.length === 0) {
      throw new BadRequestException('Select at least one article or choose another article scope');
    }

    if (articleScope !== PromotionProductScope.NONE && !ARTICLE_PROMOTION_ADVANTAGE_TYPES.includes(dto.advantageType)) {
      throw new BadRequestException('Only fixed-amount and percentage promotions can apply to shop articles');
    }

    // "Existing subscriptions only" restricts a code to subscription changes: it never applies to shop orders.
    if (
      articleScope !== PromotionProductScope.NONE &&
      dto.subscriptionEligibility === PromotionSubscriptionEligibility.EXISTING
    ) {
      throw new BadRequestException('Promotions for existing subscriptions only cannot apply to shop articles');
    }

    if (planScope === PromotionProductScope.NONE && articleScope === PromotionProductScope.NONE) {
      throw new BadRequestException('The promotion must apply to plans or articles');
    }

    if (planScope === PromotionProductScope.SELECTED) {
      for (const planId of planIds) {
        await this.servicePlansRepository.findByIdOrThrow(planId);
      }
    }

    if (articleScope === PromotionProductScope.SELECTED) {
      const found = await this.inventoryArticlesRepository.findByIds(articleIds);

      if (found.length !== articleIds.length) {
        throw new BadRequestException('An applicable article does not exist');
      }
    }

    return {
      planScope,
      applicablePlanIds: planScope === PromotionProductScope.SELECTED ? planIds : null,
      articleScope,
      applicableArticleIds: articleScope === PromotionProductScope.SELECTED ? articleIds : null,
    };
  }

  private async mapPromotion(
    promotion: PromotionEntity,
    views?: CatalogPriceViews,
  ): Promise<AdminPromotionResponseDto> {
    const redemptionCount = await this.promotionRedemptionsRepository.countByPromotion(promotion.id);
    const priceViews = views ?? (await this.priceViews([promotion])).get(promotion.id);
    const applicablePlans = await this.resolveApplicablePlans(promotion.applicablePlanIds);
    const applicableArticles = await this.resolveApplicableArticles(promotion.applicableArticleIds);

    return {
      id: promotion.id,
      code: promotion.code,
      name: promotion.name,
      description: promotion.description,
      redeemableFrom: promotion.redeemableFrom.toISOString(),
      redeemableTo: promotion.redeemableTo.toISOString(),
      maxTotalRedemptions: promotion.maxTotalRedemptions ?? undefined,
      maxPerUserRedemptions: promotion.maxPerUserRedemptions,
      isActive: promotion.isActive,
      advantageType: promotion.advantageType,
      advantageConfig: { ...promotion.advantageConfig },
      planScope: resolvePlanScope(promotion),
      applicablePlanIds: promotion.applicablePlanIds ?? null,
      applicablePlans,
      articleScope: promotion.articleScope ?? PromotionProductScope.NONE,
      applicableArticleIds: promotion.applicableArticleIds ?? null,
      applicableArticles,
      subscriptionEligibility: promotion.subscriptionEligibility,
      redemptionCount,
      createdAt: promotion.createdAt.toISOString(),
      updatedAt: promotion.updatedAt.toISOString(),
      prices: priceViews?.prices ?? [],
      currencyPrices: priceViews?.currencyPrices ?? [],
    };
  }

  private async resolveApplicablePlans(planIds: string[] | null | undefined) {
    if (!planIds || planIds.length === 0) {
      return [];
    }

    const plans = await Promise.all(planIds.map((id) => this.servicePlansRepository.findById(id)));
    const resolved = plans.filter((plan): plan is NonNullable<typeof plan> => plan != null);

    return resolved.map((plan) => ({
      id: plan.id,
      name: plan.name,
      serviceTypeName: plan.serviceType?.name ?? '',
    }));
  }

  private async resolveApplicableArticles(articleIds: string[] | null | undefined) {
    if (!articleIds || articleIds.length === 0) {
      return [];
    }

    const articles = await this.inventoryArticlesRepository.findByIds(articleIds);

    return articles.map((article) => ({ id: article.id, articleNumber: article.articleNumber, name: article.name }));
  }
}

function uniqueIds(ids?: string[] | null): string[] {
  return [...new Set((ids ?? []).filter((id) => !!id))];
}
