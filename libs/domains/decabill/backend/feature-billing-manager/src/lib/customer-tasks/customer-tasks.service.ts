import type {
  CustomerTask,
  CustomerTaskContext,
  CustomerTaskView,
} from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { CustomerAccountTasksSource } from './customer-account-tasks.source';
import { CustomerServiceTasksSource } from './customer-service-tasks.source';
import { CustomerTaskChecksRepository } from './customer-task-checks.repository';
import {
  CUSTOMER_TASKS_MAX,
  CUSTOMER_TASKS_PER_TYPE,
  DEFAULT_CHECK_MS,
  MAX_CHECK_MS,
} from './customer-tasks.constants';
import { compareCustomerTasks, customerTaskKey } from './customer-tasks.utils';

export interface CustomerTaskCaller {
  userId: string;
  mayRead: CustomerTaskContext['mayRead'];
}

/**
 * Open tasks of the signed-in customer, derived from their own records: a task disappears once its cause is gone.
 * Apart from the staff action center on purpose: staff see the tasks of their own customer account here, never the
 * tenant's.
 */
@Injectable()
export class CustomerTasksService {
  private readonly logger = new Logger(CustomerTasksService.name);

  constructor(
    private readonly account: CustomerAccountTasksSource,
    private readonly services: CustomerServiceTasksSource,
    private readonly checks: CustomerTaskChecksRepository,
  ) {}

  async list(caller: CustomerTaskCaller, now: Date = new Date()): Promise<CustomerTaskView[]> {
    const [tasks, checked] = await Promise.all([
      this.collect(caller, now),
      this.checks.findActive(getTenantIdOrDefault(), caller.userId, now),
    ]);

    return tasks.slice(0, CUSTOMER_TASKS_MAX).map((task) => ({
      ...task,
      checkedUntil: checked.get(customerTaskKey(task))?.toISOString() ?? null,
    }));
  }

  /** Checks one of the caller's current tasks off until `until`; it returns afterwards while its cause lasts. */
  async check(
    caller: CustomerTaskCaller,
    ref: Pick<CustomerTask, 'type' | 'itemId'>,
    until?: string,
    now: Date = new Date(),
  ): Promise<CustomerTaskView> {
    const end = until ? new Date(until) : new Date(now.getTime() + DEFAULT_CHECK_MS);

    if (!(end > now) || end.getTime() - now.getTime() > MAX_CHECK_MS) {
      throw new BadRequestException('until must be within the next 36 hours');
    }

    const task = (await this.collect(caller, now)).find((entry) => customerTaskKey(entry) === customerTaskKey(ref));

    if (!task) throw new NotFoundException('Task not found');

    await this.checks.check(getTenantIdOrDefault(), caller.userId, ref, end, now);

    return { ...task, checkedUntil: end.toISOString() };
  }

  async uncheck(caller: CustomerTaskCaller, ref: Pick<CustomerTask, 'type' | 'itemId'>): Promise<void> {
    await this.checks.uncheck(getTenantIdOrDefault(), caller.userId, ref);
  }

  private async collect({ userId, mayRead }: CustomerTaskCaller, now: Date): Promise<CustomerTask[]> {
    const context: CustomerTaskContext = {
      tenantId: getTenantIdOrDefault(),
      userId,
      now,
      limit: CUSTOMER_TASKS_PER_TYPE,
      mayRead,
    };
    // One failing source must not take the dashboard's other tasks with it.
    const results = await Promise.allSettled([this.account.collect(context), this.services.collect(context)]);

    if (results.every((result) => result.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;

    return results
      .flatMap((result) => {
        if (result.status === 'fulfilled') return result.value;

        this.logger.error(`Customer tasks incomplete: ${(result.reason as Error)?.message ?? result.reason}`);

        return [];
      })
      .sort(compareCustomerTasks);
  }
}
