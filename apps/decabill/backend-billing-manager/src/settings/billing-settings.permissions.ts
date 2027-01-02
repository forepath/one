import { TENANT_VIEWS, type TenantViewsApi } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { getUserFromRequest, type RequestWithUser, UserRole } from '@forepath/identity/backend';
import type { SettingsPermissions, SettingsTarget } from '@forepath/settings';
import { isConfiguredTenant, parseConfiguredTenants } from '@forepath/shared/backend';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Administrators manage the settings of their own tenant. Those of a tenant with global views also manage the values for
 * all tenants and the settings of every other tenant.
 */
@Injectable()
export class BillingSettingsPermissions implements SettingsPermissions {
  constructor(@Inject(TENANT_VIEWS) private readonly tenantViews: TenantViewsApi) {}

  /** The sign-in guards have already checked the role. */
  userIdOf(request: Request): string | null {
    return getUserFromRequest(request as RequestWithUser).userId ?? null;
  }

  describeViewer(): ReturnType<SettingsPermissions['describeViewer']> {
    const homeTenantId = getRequiredTenantId();
    const canManageGlobal = this.tenantViews.isGlobalViewsAllowed(homeTenantId);

    return {
      homeTenantId,
      canManageGlobal,
      viewableTenants: canManageGlobal ? [...parseConfiguredTenants()] : [homeTenantId],
    };
  }

  resolveTarget(
    purpose: 'read' | 'change',
    { level, viewTenantId }: Parameters<SettingsPermissions['resolveTarget']>[1],
  ): SettingsTarget {
    const { canManageGlobal } = this.describeViewer();
    const wanted = level ?? (purpose === 'read' && canManageGlobal && !viewTenantId ? 'global' : 'tenant');

    if (wanted === 'global') {
      if (!canManageGlobal) throw new ForbiddenException('Settings for all tenants are not allowed for this tenant');

      return { level: wanted, tenantId: undefined };
    }

    const tenantId = this.tenantViews.resolveViewTenant(viewTenantId);

    if (!isConfiguredTenant(tenantId, parseConfiguredTenants())) {
      throw new NotFoundException(`Unknown tenant: ${tenantId}`);
    }

    return { level: wanted, tenantId };
  }

  canWatch({ roles }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN);
  }

  /** A value for all tenants reaches everybody, that of a tenant also those who may look at all tenants. */
  liveScopesOf({ tenantId }: SettingsTarget): readonly string[] {
    const tenants = parseConfiguredTenants();

    return tenantId
      ? [...new Set([tenantId, ...tenants.filter((tenant) => this.tenantViews.isGlobalViewsAllowed(tenant))])]
      : tenants;
  }
}
