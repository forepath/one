import type { BillingCapabilities, CapabilitiesSource } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { DatevExportConfigService } from '../services/datev-export-config.service';

@Injectable()
export class DatevCapabilities implements CapabilitiesSource {
  constructor(private readonly moduleRef: ModuleRef) {}

  listCapabilities(tenantId: string): Partial<BillingCapabilities> {
    const config = this.moduleRef.get(DatevExportConfigService, { strict: false });

    return {
      datevExportEnabled: config.isEnabled(),
      unifiedExportAllowed: config.isUnifiedExportAllowedForTenant(tenantId),
    };
  }
}
