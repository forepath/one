import type { TenantViewsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { TenantsGlobalViewsConfigService } from '../services/tenants-global-views-config.service';
import { resolveAdminViewTenant } from '../utils/admin-view-tenant.util';

/** Answers areas who may look at the data of other tenants. */
@Injectable()
export class TenantViewsService implements TenantViewsApi {
  constructor(private readonly config: TenantsGlobalViewsConfigService) {}

  isGlobalViewsAllowed(tenantId: string): boolean {
    return this.config.isGlobalViewsAllowedForTenant(tenantId);
  }

  resolveViewTenant(viewTenantId?: string | null): string {
    return resolveAdminViewTenant(this.config, viewTenantId);
  }
}
