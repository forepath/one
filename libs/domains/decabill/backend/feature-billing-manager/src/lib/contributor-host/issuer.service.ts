import type { IssuerApi } from '@forepath/decabill/backend/util-contributor-host';
import { resolveSettingValue } from '@forepath/shared/backend/util-settings-overrides';
import { Injectable } from '@nestjs/common';

import { BillingIssuerConfigService } from '../services/billing-issuer-config.service';

/** Tells areas the name and country of the current tenant. */
@Injectable()
export class IssuerService implements IssuerApi {
  constructor(private readonly config: BillingIssuerConfigService) {}

  findIssuerName(): string | null {
    return resolveSettingValue('BILLING_ISSUER_NAME')?.trim() || null;
  }

  getCountry(): string {
    return (this.config.getConfig().country || 'DE').toUpperCase();
  }
}
