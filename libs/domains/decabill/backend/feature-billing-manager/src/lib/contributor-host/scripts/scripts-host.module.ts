import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PlanProvisioningService } from '../../catalog/services/plan-provisioning.service';
import { AddonEntity } from '../../entities/addon.entity';
import { ScriptEntity } from '../../entities/script.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { AddonsRepository } from '../../repositories/addons.repository';
import { ScriptsRepository } from '../../repositories/scripts.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import { SCRIPT_CHILD_ADDONS, SCRIPT_USAGE } from '../../scripts/constants/scripts.tokens';
import { AddonChildrenService } from '../../services/addon-children.service';
import { OsImageSelectionService } from '../../services/os-image-selection.service';
import { PlanOsImageValidationService } from '../../services/plan-os-image-validation.service';
import { ProviderCatalogDispatchService } from '../../services/provider-catalog-dispatch.service';
import { ScriptService } from '../../services/script.service';

import { ChildAddonsOfScriptsService } from './child-addons-of-scripts.service';
import { UsageOfScriptsService } from './usage-of-scripts.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [offer(SCRIPT_USAGE, UsageOfScriptsService), offer(SCRIPT_CHILD_ADDONS, ChildAddonsOfScriptsService)];

/** What the area scripts needs from areas that are still in this library. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AddonEntity, ScriptEntity, ServicePlanEntity, ServiceTypeEntity])],
  providers: [
    AddonChildrenService,
    AddonsRepository,
    ChildAddonsOfScriptsService,
    OsImageSelectionService,
    PlanOsImageValidationService,
    PlanProvisioningService,
    ProviderCatalogDispatchService,
    ScriptService,
    ScriptsRepository,
    ServicePlansRepository,
    ServiceTypesRepository,
    UsageOfScriptsService,
    ...OFFERS,
  ],
  exports: OFFERS.map(({ provide }) => provide),
})
export class ScriptsHostModule {}
