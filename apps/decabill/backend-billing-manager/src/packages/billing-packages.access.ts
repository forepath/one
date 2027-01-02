import { AUDIT_LOGS, type AuditLogsApi, TENANTS, type TenantsApi } from '@decabill/platform-api';
import {
  getUserFromRequest,
  readAdministratorName,
  type RequestWithUser,
  UsersRepository,
} from '@forepath/identity/backend';
import type { PackagesAccess } from '@forepath/packages';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import type { ContributorPackage } from '@forepath/shared/backend/util-contributor-packages';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** A package can read the data of all tenants, so only tenants with global views may decide about it. */
@Injectable()
export class BillingPackagesAccess implements PackagesAccess {
  constructor(
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly users: UsersRepository,
    @Inject(AUDIT_LOGS) private readonly auditLogs: AuditLogsApi,
  ) {}

  isAllowed(): boolean {
    return this.tenants.isGlobalViewsAllowed(getTenantIdOrDefault());
  }

  userIdOf(request: Request): string | undefined {
    return getUserFromRequest(request as RequestWithUser).userId;
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }

  async record({ name, version, checksum }: ContributorPackage, request: Request): Promise<void> {
    await this.auditLogs.log({
      process: 'packages',
      level: 'info',
      userId: this.userIdOf(request),
      message: `Confirmed the package ${name}`,
      context: { administrator: await this.nameOf(request), version, checksum },
    });
  }
}
