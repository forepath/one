import { Module, type OnModuleInit } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { DECABILL_BILLING_STACK_KEY, createDecabillBillingStackModule } from './decabill-billing.stack';

export const DECABILL_BILLING_CONTRIBUTOR_KEY = DECABILL_BILLING_STACK_KEY;

/** Decabill Billing integrated stack contributor: registers the stack module. */
@Module({})
export class DecabillBillingContributorModule implements OnModuleInit {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  onModuleInit(): void {
    this.integratedStackRegistry.register(createDecabillBillingStackModule());
  }
}

export const DECABILL_BILLING_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'integrated',
  sourceKey: DECABILL_BILLING_CONTRIBUTOR_KEY,
  nestModule: DecabillBillingContributorModule,
};
