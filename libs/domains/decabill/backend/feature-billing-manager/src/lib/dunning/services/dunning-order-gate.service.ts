import { ForbiddenException, Injectable } from '@nestjs/common';

import { DunningStatus, type DunningThreshold } from '../constants/dunning.constants';
import { DunningCasesRepository } from '../repositories/dunning.repositories';

import { DunningConfigService } from './dunning-config.service';

export const ORDERS_BLOCKED_MESSAGE =
  'New orders and changes are not possible while invoices are overdue. Please settle your open invoices first.';

/** Whether an open dunning case reaches a threshold (`n`: level n or higher, or in collection). */
export function caseReachesThreshold(
  dunningCase: { status: DunningStatus; level: number },
  threshold: DunningThreshold,
): boolean {
  if (threshold === 'off') {
    return false;
  }

  if (dunningCase.status === DunningStatus.IN_COLLECTION) {
    return true;
  }

  if (threshold === 'collection' || dunningCase.status === DunningStatus.CLOSED) {
    return false;
  }

  return dunningCase.level >= threshold;
}

/**
 * Order block (`DUNNING_ORDER_BLOCK_THRESHOLD`): customers with an invoice at or above the configured dunning level
 * (or in collection) cannot order, accept offers or change configurations. Admin flows are not affected.
 */
@Injectable()
export class DunningOrderGateService {
  constructor(
    private readonly config: DunningConfigService,
    private readonly cases: DunningCasesRepository,
  ) {}

  async isBlocked(userId: string): Promise<boolean> {
    const threshold = this.config.getDunningConfig().orderBlockThreshold;

    if (threshold === 'off') {
      return false;
    }

    const open = await this.cases.findOpenByUserId(userId);

    return open.some((dunningCase) => caseReachesThreshold(dunningCase, threshold));
  }

  async assertCustomerMayOrder(userId: string): Promise<void> {
    if (await this.isBlocked(userId)) {
      throw new ForbiddenException(ORDERS_BLOCKED_MESSAGE);
    }
  }
}
