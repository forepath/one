import type { TenantsApi } from '@decabill/platform-api';
import { BadRequestException } from '@nestjs/common';

import { resolveAccountingScope, type AccountingViewScope } from '../../accounting/utils/accounting-scope.util';

export type CostCenterViewScope = AccountingViewScope;

/**
 * Read scope (TENANTS_ALLOW_GLOBAL_VIEWS): the request tenant by default; another tenant or `all` (aggregate across
 * tenants) only for allowlisted tenants.
 */
export function resolveCostCenterReadScope(globalViews: TenantsApi, viewTenantId?: string | null): CostCenterViewScope {
  return resolveAccountingScope(globalViews, viewTenantId);
}

/** Write tenant: the request tenant, or another tenant for allowlisted tenants. `all` is read-only. */
export function resolveCostCenterWriteTenant(globalViews: TenantsApi, viewTenantId?: string | null): string {
  if (viewTenantId?.trim() === 'all') {
    throw new BadRequestException('Choose a tenant: the aggregate of all tenants is read-only');
  }

  return globalViews.resolveViewTenant(viewTenantId);
}
