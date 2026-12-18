import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolvePlanAllowedProviders } from '../utils/provider-selection.utils';
import { noProvisioningOptionLabel } from '../utils/scripts/integrated-provisioning-service';
import {
  encodeProvisioningOptionKey,
  resolvePlanProvisioningOptions,
  toResolvedOrderProvisioningSelection,
  type PlanProvisioningOption,
} from '../utils/scripts/plan-provisioning-options.utils';

import { AddonChildrenService } from './addon-children.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { OsImageSelectionService } from './os-image-selection.service';

export type PlanOsImageValidationInput = Pick<
  ServicePlanEntity,
  | 'serviceTypeId'
  | 'allowCustomerOsImageSelection'
  | 'allowedOsImages'
  | 'providerConfigDefaults'
  | 'allowCustomerProviderSelection'
  | 'allowedProviders'
>;

/** Unsaved compatibility lists (script / addon id → patterns) used instead of the stored ones. */
export interface PlanOsImageValidationOverrides {
  scripts?: ReadonlyMap<string, readonly string[]>;
  addons?: ReadonlyMap<string, readonly string[]>;
}

/**
 * Plan-level OS image checks: every provisioning option of a plan (with its mandatory addons) must leave at least
 * one OS image per provider, and the plan defaults must be selectable. Also re-checks active plans when a script's
 * or addon's compatibility list changes, so admins cannot break existing plans by narrowing compatibility.
 */
@Injectable()
export class PlanOsImageValidationService {
  constructor(
    private readonly osImageSelection: OsImageSelectionService,
    private readonly addonChildren: AddonChildrenService,
    private readonly addonsRepository: AddonsRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly scriptsRepository: ScriptsRepository,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
  ) {}

  async assertPlan(plan: PlanOsImageValidationInput, overrides: PlanOsImageValidationOverrides = {}): Promise<void> {
    if (!plan.serviceTypeId) {
      return;
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);
    const providers = resolvePlanAllowedProviders(plan, serviceType);
    const defaults = plan.providerConfigDefaults ?? {};
    const options = [];

    for (const option of resolvePlanProvisioningOptions(defaults)) {
      const expansion = await this.addonChildren.expandOrderSelection({
        providerConfigDefaults: defaults,
        requestedAddonIds: [],
        selection: toResolvedOrderProvisioningSelection(option),
      });
      const mandatoryAddons = (
        expansion.addonIds.length > 0 ? await this.addonsRepository.findByIds(expansion.addonIds) : []
      ).map((addon) => {
        const override = overrides.addons?.get(addon.id);

        return override ? { ...addon, compatibleOsImages: [...override] } : addon;
      });

      options.push({ option, label: await this.optionLabel(option), mandatoryAddons });
    }

    await this.osImageSelection.assertPlanOsImageConfiguration({
      plan,
      providers,
      providerDefaults: normalizeStoredProviderDefaults(serviceType.providerDefaults),
      options,
      scriptOverrides: overrides.scripts,
    });
  }

  /** Human-readable option name for error messages (script name, stack label, bare server). */
  private async optionLabel(option: PlanProvisioningOption): Promise<string> {
    if (option.type === 'none') {
      return noProvisioningOptionLabel();
    }

    if (option.type === 'integrated') {
      return this.integratedStackRegistry?.labelFor(option.service) ?? option.service;
    }

    return (await this.scriptsRepository.findById(option.scriptId))?.name ?? encodeProvisioningOptionKey(option);
  }

  /**
   * Re-validates active plans after a compatibility change; `affects` narrows the plans to check. The error names
   * the first plan that would be left without a usable OS image.
   */
  async assertActivePlansStillValid(
    affects: (plan: ServicePlanEntity) => boolean,
    overrides: PlanOsImageValidationOverrides = {},
  ): Promise<void> {
    const plans = (await this.servicePlansRepository.findAllActiveWithServiceType()).filter(
      (plan) => plan.serviceTypeId != null && affects(plan),
    );

    for (const plan of plans) {
      try {
        await this.assertPlan(plan, overrides);
      } catch (error) {
        if (error instanceof BadRequestException) {
          throw new BadRequestException(`Service plan "${plan.name}" would become unorderable: ${error.message}`);
        }

        throw error;
      }
    }
  }
}
