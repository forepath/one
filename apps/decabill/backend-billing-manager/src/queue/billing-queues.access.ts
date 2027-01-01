import {
  BillingAuditLogsRepository,
  TenantsGlobalViewsConfigService,
} from '@forepath/decabill/backend/feature-billing-manager';
import {
  getUserFromRequest,
  readAdministratorName,
  type RequestWithUser,
  UserRole,
  UsersRepository,
} from '@forepath/identity/backend';
import type { QueueAction, QueuesAccess } from '@forepath/queues';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** A queue holds the jobs of all tenants, so only tenants with global views may see it. */
@Injectable()
export class BillingQueuesAccess implements QueuesAccess {
  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly users: UsersRepository,
    private readonly auditLogs: BillingAuditLogsRepository,
  ) {}

  isAllowed(): boolean {
    return this.globalViews.isGlobalViewsAllowedForTenant(getTenantIdOrDefault());
  }

  canWatch({ roles, scopeKey }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN) && this.globalViews.isGlobalViewsAllowedForTenant(scopeKey);
  }

  liveScopes(): readonly string[] {
    return this.globalViews.getAllowedTenants();
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }

  async record({ kind, queue, jobName, jobId }: QueueAction, request: Request): Promise<void> {
    await this.auditLogs.create({
      process: 'queues',
      level: 'info',
      tenantId: getTenantIdOrDefault(),
      userId: getUserFromRequest(request as RequestWithUser).userId,
      message: kind === 'retry' ? `Retried the job ${jobName}` : `Started the schedule ${jobName}`,
      context: { administrator: await this.nameOf(request), queue, jobId },
    });
  }
}
