import { collectRequiredAddonIds } from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException, Injectable } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { parsePlanAllowedAddonIds } from '../utils/plan-addons.utils';
import { isPlanOrderable } from '../utils/provider-availability.utils';
import {
  resolvePlanProvisioningOptions,
  type PlanProvisioningOption,
} from '../utils/scripts/plan-provisioning-options.utils';

import { AddonChildrenService } from './addon-children.service';

/** 403 code when a customer has no access to an add-on: no plan offers it and none of their services has it. */
export const ADDON_NOT_OFFERED_CODE = 'ADDON_NOT_OFFERED';

/** Which add-ons customers can get with the orderable plans of the current tenant. */
@Injectable()
export class AddonOfferingService {
  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly addonChildren: AddonChildrenService,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
  ) {}

  /** Module keys (of `candidates`) a customer can use: offered by a plan, or pending / active on one of their services. */
  async findAvailableModuleKeys(userId: string, candidates: readonly string[]): Promise<string[]> {
    const own = new Set(await this.subscriptionAddonsRepository.findActiveModuleKeysForUser(userId, candidates));
    const offered = new Set(await this.findOfferedModuleKeys(candidates.filter((key) => !own.has(key))));

    return candidates.filter((key) => own.has(key) || offered.has(key));
  }

  /** Refuses (403 `ADDON_NOT_OFFERED`) preparing something for an add-on the customer cannot get. */
  async assertAvailable(userId: string, moduleKey: string): Promise<void> {
    if ((await this.findAvailableModuleKeys(userId, [moduleKey])).length === 0) {
      throw new ForbiddenException({ message: 'This add-on is not available', code: ADDON_NOT_OFFERED_CODE });
    }
  }

  /**
   * Module keys (of `candidates`) with an active catalog add-on that at least one active, orderable plan offers:
   * listed by the plan itself, or added on order by a provisioning option or by another offered add-on.
   */
  async findOfferedModuleKeys(candidates: readonly string[]): Promise<string[]> {
    if (candidates.length === 0) {
      return [];
    }

    const plans = (await this.servicePlansRepository.findAllActiveWithServiceType()).filter(
      (plan) => !!plan.serviceTypeId && isPlanOrderable(plan, plan.serviceType),
    );
    const listed = new Set(plans.flatMap((plan) => parsePlanAllowedAddonIds(plan.providerConfigDefaults)));
    const direct = await this.moduleKeysOf([...listed], candidates);

    if (direct.length === candidates.length) {
      return direct;
    }

    // Child add-ons are not part of one-time plans.
    const recurring = plans.filter((plan) => plan.billingIntervalType !== BillingIntervalType.ONCE);
    const options = new Map<string, PlanProvisioningOption>();

    for (const option of recurring.flatMap((plan) => resolvePlanProvisioningOptions(plan.providerConfigDefaults))) {
      options.set(JSON.stringify(option), option);
    }

    const roots = new Set(recurring.flatMap((plan) => parsePlanAllowedAddonIds(plan.providerConfigDefaults)));

    for (const option of options.values()) {
      for (const link of await this.addonChildren.childLinksForProvisioningOption(option)) {
        if (link.mandatory) roots.add(link.addonId);
      }
    }

    const { childrenOf } = await this.addonChildren.buildChildResolver(roots);
    const reachable = collectRequiredAddonIds({ rootIds: roots, keptActiveIds: [], childrenOf });

    return await this.moduleKeysOf([...new Set([...listed, ...reachable])], candidates);
  }

  private async moduleKeysOf(addonIds: string[], candidates: readonly string[]): Promise<string[]> {
    const addons = await this.addonsRepository.findByIds(addonIds);
    const keys = new Set(
      addons
        .filter((addon) => addon.isActive && addon.implementationType === 'module')
        .map((addon) => addon.moduleKey ?? ''),
    );

    return candidates.filter((key) => keys.has(key));
  }
}
