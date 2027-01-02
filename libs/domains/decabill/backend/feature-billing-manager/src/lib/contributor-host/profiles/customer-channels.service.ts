import { OUTPUT_API, type OutputApi } from '@decabill/output-api';
import type { CustomerChannelsApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';

/** Providers are taken when needed: their modules need this one to start. */
@Injectable()
export class CustomerChannelsService implements CustomerChannelsApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  isPostalDeliveryAvailable(): boolean {
    return this.moduleRef.get<OutputApi>(OUTPUT_API, { strict: false }).getPostalAvailability().available;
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
