import { type BillingCapabilities, type CapabilitiesSource, TENANTS } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';

/** Whether accounting is on, and what is missing for it. */
@Injectable()
export class AccountingCapabilities implements CapabilitiesSource {
  constructor(private readonly moduleRef: ModuleRef) {}

  listCapabilities(tenantId: string): Partial<BillingCapabilities> {
    const config = this.moduleRef.get(AccountingConfigService, { strict: false });
    const tenants = this.moduleRef.get(TENANTS, { strict: false });
    const enabled = config.isEnabled();

    return {
      accountingEnabled: enabled,
      accountingGlobalAccess: enabled && tenants.isGlobalViewsAllowed(tenantId),
      accountingCountry: enabled ? config.getConfig().country : null,
      accountingMissingPrerequisites: enabled ? [] : config.getMissingCorePrerequisites(),
    };
  }
}
