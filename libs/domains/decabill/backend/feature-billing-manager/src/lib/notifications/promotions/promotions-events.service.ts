import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import { toIsoString } from '../utils/event-values.utils';

@Injectable()
export class PromotionsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  /** Promotion master data; never the description or the advantage configuration. */
  publishPromotion(
    type: 'promotion.created' | 'promotion.updated' | 'promotion.deactivated',
    promotion: {
      id: string;
      code: string;
      isActive: boolean;
      advantageType: string;
      redeemableFrom: Date | string;
      redeemableTo: Date | string;
      maxTotalRedemptions?: number | null;
      maxPerUserRedemptions?: number | null;
      planScope?: string | null;
      applicablePlanIds?: string[] | null;
      articleScope?: string | null;
      applicableArticleIds?: string[] | null;
      subscriptionEligibility?: string | null;
    },
  ): void {
    this.events.publish(type, {
      id: promotion.id,
      code: promotion.code,
      isActive: promotion.isActive,
      advantageType: promotion.advantageType,
      redeemableFrom: toIsoString(promotion.redeemableFrom),
      redeemableTo: toIsoString(promotion.redeemableTo),
      maxTotalRedemptions: promotion.maxTotalRedemptions ?? null,
      maxPerUserRedemptions: promotion.maxPerUserRedemptions ?? null,
      planScope: promotion.planScope ?? null,
      applicablePlanIds: promotion.applicablePlanIds ? [...promotion.applicablePlanIds] : null,
      articleScope: promotion.articleScope ?? null,
      applicableArticleIds: promotion.applicableArticleIds ? [...promotion.applicableArticleIds] : null,
      subscriptionEligibility: promotion.subscriptionEligibility ?? null,
    });
  }

  publishPromotionRedemptionCreated(redemption: {
    promotionId: string;
    redemptionId: string;
    /** Subscription redemptions (`null` for article orders). */
    subscriptionId: string | null;
    /** Article order redemptions (`null` for subscriptions). */
    articleOrderId?: string | null;
    code: string;
    userId: string;
    currency?: string | null;
  }): void {
    this.events.publish(
      'promotion.redemption.created',
      {
        promotionId: redemption.promotionId,
        redemptionId: redemption.redemptionId,
        subscriptionId: redemption.subscriptionId,
        articleOrderId: redemption.articleOrderId ?? null,
        code: redemption.code,
        userId: redemption.userId,
        currency: redemption.currency ?? null,
      },
      redemption.userId,
    );
  }
}
