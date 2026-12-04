import { BadRequestException } from '@nestjs/common';

import { resolveAccountingScope, type AccountingViewScope } from '../../accounting/utils/accounting-scope.util';
import type { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { resolveAdminViewTenant } from '../../utils/admin-view-tenant.util';

export type CostCenterViewScope = AccountingViewScope;

/**
 * Read scope (TENANTS_ALLOW_GLOBAL_VIEWS): the request tenant by default; another tenant or `all` (aggregate across
 * tenants) only for allowlisted tenants.
 */
export function resolveCostCenterReadScope(
  globalViews: TenantsGlobalViewsConfigService,
  viewTenantId?: string | null,
): CostCenterViewScope {
  return resolveAccountingScope(globalViews, viewTenantId);
}

/** Write tenant: the request tenant, or another tenant for allowlisted tenants. `all` is read-only. */
export function resolveCostCenterWriteTenant(
  globalViews: TenantsGlobalViewsConfigService,
  viewTenantId?: string | null,
): string {
  if (viewTenantId?.trim() === 'all') {
    throw new BadRequestException('Choose a tenant: the aggregate of all tenants is read-only');
  }

  return resolveAdminViewTenant(globalViews, viewTenantId);
}
