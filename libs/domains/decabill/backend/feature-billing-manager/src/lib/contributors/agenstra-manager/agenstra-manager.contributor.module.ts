import { Module, type OnModuleInit } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';
import {
  IntegratedProvisioningService,
  integratedProvisioningServiceLabel,
} from '../../utils/scripts/integrated-provisioning-service';

import {
  buildAgentManagerScriptFromRequest,
  buildAgentManagerProvisioningScript,
  buildAgentManagerUpdateCommand,
} from './agent-manager.utils';

export const AGENSTRA_MANAGER_CONTRIBUTOR_KEY = IntegratedProvisioningService.AgenstraManager;

@Module({})
export class AgenstraManagerContributorModule implements OnModuleInit {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  onModuleInit(): void {
    this.integratedStackRegistry.register({
      // apt + Docker's Ubuntu install method: Ubuntu only.
      compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      key: AGENSTRA_MANAGER_CONTRIBUTOR_KEY,
      displayName: integratedProvisioningServiceLabel(AGENSTRA_MANAGER_CONTRIBUTOR_KEY),
      serviceTabs: [],
      buildUserData: ({ hostname, baseDomain, effectiveConfig }) =>
        buildAgentManagerProvisioningScript(buildAgentManagerScriptFromRequest(effectiveConfig, hostname, baseDomain)),
      buildUpdateCommand: buildAgentManagerUpdateCommand,
    });
  }
}

export const AGENSTRA_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'integrated',
  sourceKey: AGENSTRA_MANAGER_CONTRIBUTOR_KEY,
  nestModule: AgenstraManagerContributorModule,
};
