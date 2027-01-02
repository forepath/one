import {
  DynamicProviderLoaderService,
  registerDynamicProviders,
} from '@forepath/shared/backend/util-dynamic-provider-registry';

import { ClientProvisioningController } from '../../controllers/client-provisioning.controller';
import { ProvisioningReferenceEntity } from '../../entities/provisioning-reference.entity';
import { ProvisioningProviderFactory } from '../../providers/provisioning-provider.factory';
import { ProvisioningProvider } from '../../providers/provisioning-provider.interface';
import { ProvisioningReferencesRepository } from '../../repositories/provisioning-references.repository';
import { ProvisioningService } from '../../services/provisioning.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `provisioning` adds to the module. */
export const PROVISIONING_PARTS: ModuleParts = {
  entities: [ProvisioningReferenceEntity],
  controllers: [ClientProvisioningController],
  providers: [
    ProvisioningService,
    ProvisioningProviderFactory,
    ProvisioningReferencesRepository,
    DynamicProviderLoaderService,
    {
      provide: 'PROVISIONING_PROVIDERS',
      useFactory: async (factory: ProvisioningProviderFactory, dynamicLoader: DynamicProviderLoaderService) => {
        await registerDynamicProviders<ProvisioningProvider>({
          envKey: 'DYNAMIC_PROVISIONING_PROVIDERS',
          criticality: 'critical',
          register: (provider) => factory.registerProvider(provider),
          dynamicLoader,
          loggerContext: 'ProvisioningProviderFactory',
        });

        return factory;
      },
      inject: [ProvisioningProviderFactory, DynamicProviderLoaderService],
    },
  ],
  exports: [ProvisioningReferencesRepository, ProvisioningService, ProvisioningProviderFactory],
};
