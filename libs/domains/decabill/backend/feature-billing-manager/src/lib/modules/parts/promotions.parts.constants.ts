import { AdminPromotionsController } from '../../controllers/admin-promotions.controller';
import { PromotionsController } from '../../controllers/promotions.controller';
import { InvoicePromotionApplicationEntity } from '../../entities/invoice-promotion-application.entity';
import { PromotionRedemptionEntity } from '../../entities/promotion-redemption.entity';
import { PromotionEntity } from '../../entities/promotion.entity';
import { InvoicePromotionApplicationsRepository } from '../../repositories/invoice-promotion-applications.repository';
import { PromotionRedemptionsRepository } from '../../repositories/promotion-redemptions.repository';
import { PromotionsRepository } from '../../repositories/promotions.repository';
import { PromotionAdminService } from '../../services/promotion-admin.service';
import { PromotionApplicationService } from '../../services/promotion-application.service';
import { PromotionRedemptionService } from '../../services/promotion-redemption.service';
import { PromotionValidationService } from '../../services/promotion-validation.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for promotions. */
export const PROMOTIONS_PARTS = {
  controllers: { promotions: [PromotionsController, AdminPromotionsController] },
  entities: { promotions: [InvoicePromotionApplicationEntity, PromotionEntity, PromotionRedemptionEntity] },
  providers: [
    PromotionValidationService,
    PromotionRedemptionService,
    PromotionApplicationService,
    PromotionAdminService,
    InvoicePromotionApplicationsRepository,
    PromotionsRepository,
    PromotionRedemptionsRepository,
  ],
  exports: [],
} satisfies AreaModuleParts;
