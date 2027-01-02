import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { PromotionSubscriptionsApi } from '../types/promotion-subscriptions.types';
import type { PromotionArticlesApi, PromotionPlansApi } from '../types/promotion-targets.types';

/** What the application answers for the area. */
export const PROMOTION_PLANS = areaToken<PromotionPlansApi>('promotions', 'plans');
export const PROMOTION_ARTICLES = areaToken<PromotionArticlesApi>('promotions', 'articles');
export const PROMOTION_SUBSCRIPTIONS = areaToken<PromotionSubscriptionsApi>('promotions', 'subscriptions');
