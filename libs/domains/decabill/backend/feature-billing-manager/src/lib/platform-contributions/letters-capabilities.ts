import type { BillingCapabilities, CapabilitiesSource } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { PostalLetterService } from '../postal-providers/postal-letter.service';

@Injectable()
export class LettersCapabilities implements CapabilitiesSource {
  constructor(private readonly moduleRef: ModuleRef) {}

  listCapabilities(): Partial<BillingCapabilities> {
    return { postalDelivery: this.moduleRef.get(PostalLetterService, { strict: false }).getAvailability() };
  }
}
