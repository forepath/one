import type { IssuerApi } from '@forepath/decabill/backend/util-contributor-host';
import { resolveSettingValue } from '@forepath/shared/backend/util-settings-overrides';
import { Injectable } from '@nestjs/common';

/** Tells areas the company name of the current tenant. */
@Injectable()
export class IssuerService implements IssuerApi {
  findIssuerName(): string | null {
    return resolveSettingValue('BILLING_ISSUER_NAME')?.trim() || null;
  }
}
