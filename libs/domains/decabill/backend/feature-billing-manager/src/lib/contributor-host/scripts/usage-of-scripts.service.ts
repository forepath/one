import { Injectable } from '@nestjs/common';

import { PlanProvisioningService } from '../../catalog/services/plan-provisioning.service';
import type { ScriptUsageApi } from '../../scripts/types/script-usage.types';
import { PlanOsImageValidationService } from '../../services/plan-os-image-validation.service';
import { collectCustomScriptIdsFromPlanDefaults } from '../../utils/scripts/plan-provisioning-options.utils';

/** Tells the area scripts which plans offer a script. Goes with the area catalog. */
@Injectable()
export class UsageOfScriptsService implements ScriptUsageApi {
  constructor(
    private readonly planProvisioning: PlanProvisioningService,
    private readonly planOsImages: PlanOsImageValidationService,
  ) {}

  async assertNotOffered(scriptId: string): Promise<void> {
    await this.planProvisioning.assertNotReferencedByActivePlans(scriptId);
  }

  async assertPlansStayOrderable(scriptId: string, compatibleOsImages: readonly string[]): Promise<void> {
    await this.planOsImages.assertActivePlansStillValid(
      (plan) => collectCustomScriptIdsFromPlanDefaults(plan.providerConfigDefaults).includes(scriptId),
      { scripts: new Map([[scriptId, compatibleOsImages]]) },
    );
  }
}
