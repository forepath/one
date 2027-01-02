import { BILLING_DEFAULT_LANGUAGE_KEY } from '@decabill/platform-api';
import type { ProfileDefaultsApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';

/** Settings of the tenant for customers who have not chosen a currency or a language. */
@Injectable()
export class ProfileDefaultsService implements ProfileDefaultsApi {
  findCurrency(): string | undefined {
    return process.env.BILLING_DEFAULT_CURRENCY;
  }

  findLanguage(): string | undefined {
    return process.env[BILLING_DEFAULT_LANGUAGE_KEY];
  }
}
