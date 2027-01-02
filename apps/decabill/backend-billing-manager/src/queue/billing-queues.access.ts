import { AUDIT_LOGS, type AuditLogsApi, TENANTS, type TenantsApi } from '@decabill/platform-api';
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
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** A queue holds the jobs of all tenants, so only tenants with global views may see it. */
@Injectable()
export class BillingQueuesAccess implements QueuesAccess {
  constructor(
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    private readonly users: UsersRepository,
    @Inject(AUDIT_LOGS) private readonly auditLogs: AuditLogsApi,
  ) {}

  isAllowed(): boolean {
    return this.tenants.isGlobalViewsAllowed(getTenantIdOrDefault());
  }

  canWatch({ roles, scopeKey }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN) && this.tenants.isGlobalViewsAllowed(scopeKey);
  }

  liveScopes(): readonly string[] {
    return this.tenants.listGlobalViewTenants();
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }

  async record({ kind, queue, jobName, jobId }: QueueAction, request: Request): Promise<void> {
    await this.auditLogs.log({
      process: 'queues',
      level: 'info',
      userId: getUserFromRequest(request as RequestWithUser).userId,
      message: kind === 'retry' ? `Retried the job ${jobName}` : `Started the schedule ${jobName}`,
      context: { administrator: await this.nameOf(request), queue, jobId },
    });
  }
}
