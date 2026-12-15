import { Module, type OnModuleInit } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';
import {
  IntegratedProvisioningService,
  integratedProvisioningServiceLabel,
} from '../../utils/scripts/integrated-provisioning-service';

import {
  buildAgentControllerUpdateCommand,
  buildBillingProvisioningScript,
  buildProvisioningConfigFromRequest,
} from './agent-controller.utils';

export const AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY = IntegratedProvisioningService.AgenstraController;

@Module({})
export class AgenstraControllerContributorModule implements OnModuleInit {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  onModuleInit(): void {
    this.integratedStackRegistry.register({
      // apt + Docker's Ubuntu install method: Ubuntu only.
      compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      key: AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY,
      displayName: integratedProvisioningServiceLabel(AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY),
      serviceTabs: [],
      buildUserData: ({ hostname, baseDomain, effectiveConfig }) =>
        buildBillingProvisioningScript(buildProvisioningConfigFromRequest(effectiveConfig, hostname, baseDomain)),
      buildUpdateCommand: buildAgentControllerUpdateCommand,
    });
  }
}

export const AGENSTRA_CONTROLLER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'integrated',
  sourceKey: AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY,
  nestModule: AgenstraControllerContributorModule,
};
