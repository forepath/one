import { Injectable } from '@nestjs/common';

import { AddonEntity } from '../../../entities/addon.entity';
import { BillingIntervalType } from '../../../entities/service-plan.entity';
import { AddonsRepository } from '../../../repositories/addons.repository';
import { planHasIntegratedProvisioning } from '../../../utils/plan-addons.utils';
import { CONTAINER_MANAGER_ADDON_KEY, CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';

/**
 * Ensures the first-party Container Manager catalog addon exists so admins can offer it on integrated Docker-host
 * plans (plan lists or integrated stack child addons). It is never forced onto a plan.
 */
@Injectable()
export class ContainerManagerCatalogService {
  constructor(private readonly addonsRepository: AddonsRepository) {}

  async ensureCatalogAddon(): Promise<AddonEntity> {
    const existing = await this.addonsRepository.findByKey(CONTAINER_MANAGER_ADDON_KEY);

    if (existing) {
      if (
        existing.implementationType !== 'module' ||
        existing.moduleKey !== CONTAINER_MANAGER_MODULE_KEY ||
        !existing.isActive
      ) {
        return await this.addonsRepository.update(existing.id, {
          name: 'Container Manager',
          description:
            existing.description ??
            'Docker host insights: compose projects, containers, images, volumes and networks with usage, logs and actions.',
          implementationType: 'module',
          moduleKey: CONTAINER_MANAGER_MODULE_KEY,
          basePrice: existing.basePrice ?? '0',
          priceIntervalType: existing.priceIntervalType ?? BillingIntervalType.MONTH,
          priceIntervalValue: existing.priceIntervalValue ?? 1,
          isActive: true,
        });
      }

      return existing;
    }

    return await this.addonsRepository.create({
      key: CONTAINER_MANAGER_ADDON_KEY,
      name: 'Container Manager',
      description:
        'Docker host insights: compose projects, containers, images, volumes and networks with usage, logs and actions.',
      implementationType: 'module',
      moduleKey: CONTAINER_MANAGER_MODULE_KEY,
      configSchema: {},
      compatibleProviders: [],
      basePrice: '0',
      priceIntervalType: BillingIntervalType.MONTH,
      priceIntervalValue: 1,
      isActive: true,
    });
  }

  /** `onPlanSaved` hook: plans with an integrated stack can offer Container Manager, so its catalog add-on must exist. */
  async ensureForPlan(providerConfigDefaults: Record<string, unknown>): Promise<void> {
    if (planHasIntegratedProvisioning(providerConfigDefaults)) {
      await this.ensureCatalogAddon();
    }
  }
}
