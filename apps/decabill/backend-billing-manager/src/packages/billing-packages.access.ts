import {
  BillingAuditLogsRepository,
  TenantsGlobalViewsConfigService,
} from '@forepath/decabill/backend/feature-billing-manager';
import {
  getUserFromRequest,
  readAdministratorName,
  type RequestWithUser,
  UsersRepository,
} from '@forepath/identity/backend';
import type { PackagesAccess } from '@forepath/packages';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import type { ContributorPackage } from '@forepath/shared/backend/util-contributor-packages';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** A package can read the data of all tenants, so only tenants with global views may decide about it. */
@Injectable()
export class BillingPackagesAccess implements PackagesAccess {
  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly users: UsersRepository,
    private readonly auditLogs: BillingAuditLogsRepository,
  ) {}

  isAllowed(): boolean {
    return this.globalViews.isGlobalViewsAllowedForTenant(getTenantIdOrDefault());
  }

  userIdOf(request: Request): string | undefined {
    return getUserFromRequest(request as RequestWithUser).userId;
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }

  async record({ name, version, checksum }: ContributorPackage, request: Request): Promise<void> {
    await this.auditLogs.create({
      process: 'packages',
      level: 'info',
      tenantId: getTenantIdOrDefault(),
      userId: this.userIdOf(request),
      message: `Confirmed the package ${name}`,
      context: { administrator: await this.nameOf(request), version, checksum },
    });
  }
}
