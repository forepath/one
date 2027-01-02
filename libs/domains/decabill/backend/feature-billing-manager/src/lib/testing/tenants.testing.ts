import type { TenantsApi } from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

/** Tenants for specs. Only `isGlobalViewsAllowed` decides who may see others. */
export function createTestTenants<T extends Pick<TenantsApi, 'isGlobalViewsAllowed'>>(
  views: T,
): T & Pick<TenantsApi, 'resolveViewTenant'> {
  return Object.assign(views, {
    resolveViewTenant: (wished?: string | null): string => {
      const tenantId = getTenantIdOrDefault();

      if (wished?.trim() && wished.trim() !== tenantId && !views.isGlobalViewsAllowed(tenantId)) {
        throw new ForbiddenException();
      }

      return wished?.trim() || tenantId;
    },
  });
}
