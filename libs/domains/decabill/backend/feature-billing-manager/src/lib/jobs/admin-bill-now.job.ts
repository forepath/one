import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { type AdminBillNowCoordinatorPayload, type AdminBillNowUnitPayload } from '../queue/admin-bill-now.payload';
import { AdminBillNowService } from '../services/admin-bill-now.service';
import { OpenPositionInvoiceJobHandler } from '../services/open-position-invoice.job-handler';

export type AdminBillNowPayload = AdminBillNowUnitPayload & { triggeredBy: string };

@Injectable()
export class AdminBillNowFinder
  implements JobFinder<FoundPayload<AdminBillNowPayload>, AdminBillNowCoordinatorPayload>
{
  constructor(private readonly adminBillNow: AdminBillNowService) {}

  async find({
    userId: onlyUserId,
    adminUserId,
    scope,
    requestId,
  }: AdminBillNowCoordinatorPayload): Promise<Array<FoundPayload<AdminBillNowPayload>>> {
    const userIds = await this.adminBillNow.resolveTargetUserIds({ userId: onlyUserId });

    return userIds.map((userId) => ({ userId, adminUserId, triggeredBy: adminUserId, scope, requestId }));
  }
}

@Injectable()
export class AdminBillNowRunner implements JobRunner<AdminBillNowPayload> {
  constructor(private readonly openPositions: OpenPositionInvoiceJobHandler) {}

  async run({ userId, triggeredBy, scope, requestId }: AdminBillNowPayload): Promise<void> {
    await this.openPositions.processUserOpenPositions(userId, { triggeredBy, scope, requestId });
  }
}

/** "Bill now" of an administrator: started by hand, and ahead of the nightly price calculation. */
export const adminBillNowJob = defineJob<AdminBillNowPayload, AdminBillNowCoordinatorPayload>({
  name: 'admin-bill-now',
  queue: 'billing',
  coordinatorQueue: 'billing',
  per: 'tenant',
  find: AdminBillNowFinder,
  run: AdminBillNowRunner,
  id: ({ tenantId, userId, requestId }) => ['admin-bill-now:user', tenantId, userId, requestId],
  lock: ({ userId }) => `customer-invoicing:${userId}`,
  timeout: '10m',
  visible: ['userId', 'requestId'],
});
