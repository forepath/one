import type { BillingCapabilities, CapabilitiesSource } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';

import { PostalProvidersService } from './postal-providers.service';

/** Tells the consoles whether documents can be sent as letters. */
@Injectable()
export class LettersCapabilitiesService implements CapabilitiesSource {
  constructor(private readonly providers: PostalProvidersService) {}

  listCapabilities(): Partial<BillingCapabilities> {
    return { postalDelivery: this.providers.getAvailability() };
  }
}
