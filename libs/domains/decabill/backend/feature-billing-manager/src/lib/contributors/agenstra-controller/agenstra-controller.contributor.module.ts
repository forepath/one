import { Module, type OnModuleInit } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { AGENSTRA_CONTROLLER_STACK_KEY, createAgenstraControllerStackModule } from './agenstra-controller.stack';

export const AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY = AGENSTRA_CONTROLLER_STACK_KEY;

/** Agenstra Controller integrated stack contributor: registers the stack module. */
@Module({})
export class AgenstraControllerContributorModule implements OnModuleInit {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  onModuleInit(): void {
    this.integratedStackRegistry.register(createAgenstraControllerStackModule());
  }
}

export const AGENSTRA_CONTROLLER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'integrated',
  sourceKey: AGENSTRA_CONTROLLER_CONTRIBUTOR_KEY,
  nestModule: AgenstraControllerContributorModule,
};
