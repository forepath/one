import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InvoiceEntity } from '../../entities/invoice.entity';
import { OpenPositionEntity } from '../../entities/open-position.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InventoryArticlesRepository } from '../../inventory/repositories/inventory-articles.repository';
import {
  PROMOTION_ARTICLES,
  PROMOTION_PLANS,
  PROMOTION_SUBSCRIPTIONS,
} from '../../promotions/constants/promotions.tokens';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { OpenPositionsRepository } from '../../repositories/open-positions.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { PricingService } from '../../services/pricing.service';
import { SubscriptionChargePeriodService } from '../../services/subscription-charge-period.service';

import { SubscriptionsOfPromotionsService } from './subscriptions-of-promotions.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [
  // Goes with the area catalog.
  offer(PROMOTION_PLANS, ServicePlansRepository),
  // Goes with the area inventory.
  offer(PROMOTION_ARTICLES, InventoryArticlesRepository),
  offer(PROMOTION_SUBSCRIPTIONS, SubscriptionsOfPromotionsService),
];

/** What the area promotions needs from areas that are still in this library. */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      InventoryArticleEntity,
      InvoiceEntity,
      OpenPositionEntity,
      ServicePlanEntity,
      SubscriptionEntity,
      SubscriptionItemEntity,
    ]),
  ],
  providers: [
    InventoryArticlesRepository,
    InvoicesRepository,
    OpenPositionsRepository,
    PricingService,
    ServicePlansRepository,
    SubscriptionChargePeriodService,
    SubscriptionItemsRepository,
    SubscriptionsOfPromotionsService,
    SubscriptionsRepository,
    ...OFFERS,
  ],
  exports: OFFERS.map(({ provide }) => provide),
})
export class PromotionsHostModule {}
