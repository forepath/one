import type { TenantsApi } from '@decabill/platform-api';
import {
  getTenantIdOrDefault,
  isConfiguredTenant,
  parseConfiguredTenants,
} from '@forepath/shared/backend/util-http-context';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';

import { PLATFORM_SETTINGS } from '../constants/platform.settings';
import { resolveTenantFrontendUrl } from '../utils/tenant-frontend-url.utils';

/** Knows the tenants, the addresses of their consoles and who may look at the data of other tenants. */
@Injectable()
export class TenantsService implements TenantsApi {
  constructor(@Inject(PLATFORM_SETTINGS.token) private readonly settings: SettingsOf<typeof PLATFORM_SETTINGS>) {}

  getConfiguredTenants(): readonly string[] {
    return parseConfiguredTenants();
  }

  isValidTenant(tenantId: string): boolean {
    return isConfiguredTenant(tenantId, this.getConfiguredTenants());
  }

  getFrontendUrlForTenant(tenantId: string): string {
    return resolveTenantFrontendUrl(tenantId, {
      tenants: this.settings.tenantFrontendUrls,
      default: this.settings.frontendUrl,
      legacyReturnUrl: this.settings.legacyReturnUrl,
    });
  }

  listGlobalViewTenants(): readonly string[] {
    return this.settings.globalViewTenants;
  }

  isGlobalViewsAllowed(tenantId: string): boolean {
    return this.listGlobalViewTenants().includes(tenantId);
  }

  resolveViewTenant(viewTenantId?: string | null): string {
    const ownTenant = getTenantIdOrDefault();
    const wished = viewTenantId?.trim();

    if (!wished || wished === ownTenant) return ownTenant;

    if (!this.isGlobalViewsAllowed(ownTenant)) {
      throw new ForbiddenException('Cross-tenant admin views are not allowed for this tenant');
    }

    return wished;
  }
}
