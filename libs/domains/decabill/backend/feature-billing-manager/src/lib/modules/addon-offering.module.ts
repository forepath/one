import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AddonEntity } from '../entities/addon.entity';
import { ScriptEntity } from '../entities/script.entity';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonOfferingService } from '../services/addon-offering.service';

/**
 * Which add-ons customers can get ({@link AddonOfferingService}), for the host and for contributor modules. Global so
 * contributors do not import BillingModule (circular); the module registries come from BillingContributorHostModule.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AddonEntity, ScriptEntity, ServicePlanEntity, SubscriptionAddonEntity])],
  providers: [
    AddonsRepository,
    ScriptsRepository,
    ServicePlansRepository,
    SubscriptionAddonsRepository,
    AddonChildrenService,
    AddonOfferingService,
  ],
  exports: [AddonOfferingService],
})
export class AddonOfferingModule {}
