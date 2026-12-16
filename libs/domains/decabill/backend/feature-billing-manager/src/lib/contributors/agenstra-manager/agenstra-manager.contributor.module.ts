import { Module, type OnModuleInit } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { AGENSTRA_MANAGER_STACK_KEY, createAgenstraManagerStackModule } from './agenstra-manager.stack';

export const AGENSTRA_MANAGER_CONTRIBUTOR_KEY = AGENSTRA_MANAGER_STACK_KEY;

/** Agenstra Manager integrated stack contributor: registers the stack module. */
@Module({})
export class AgenstraManagerContributorModule implements OnModuleInit {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  onModuleInit(): void {
    this.integratedStackRegistry.register(createAgenstraManagerStackModule());
  }
}

export const AGENSTRA_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'integrated',
  sourceKey: AGENSTRA_MANAGER_CONTRIBUTOR_KEY,
  nestModule: AgenstraManagerContributorModule,
};
