import type { CustomerChannelsApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';
import { PostalProviderFactory } from '../../postal-providers/postal-provider.factory';

/** Providers are taken when needed: the billing module registers them, and itself needs the areas to start. */
@Injectable()
export class CustomerChannelsService implements CustomerChannelsApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  isPostalDeliveryAvailable(): boolean {
    return this.moduleRef.get(PostalProviderFactory, { strict: false }).getDefaultConfiguredProvider() != null;
  }

  supportsAutoPayment(): boolean {
    try {
      return this.moduleRef
        .get(PaymentProcessorFactory, { strict: false })
        .getProcessor(process.env.BILLING_DEFAULT_PAYMENT_PROCESSOR ?? 'stripe')
        .supportsAutoPayment();
    } catch {
      return false;
    }
  }
}
