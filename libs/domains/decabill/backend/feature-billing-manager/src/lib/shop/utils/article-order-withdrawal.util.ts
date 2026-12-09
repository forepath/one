import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import {
  ARTICLE_ORDER_WITHDRAWABLE_STATUSES,
  ArticleOrderStatus,
  type ArticleOrderWithdrawalPhase,
} from '../constants/shop.constants';

export interface ArticleOrderWithdrawalDecision {
  canWithdraw: boolean;
  phase: ArticleOrderWithdrawalPhase;
  reason?: string;
}

/**
 * Statutory withdrawal of an article order, like a plan before provisioning: possible while fulfilment has not
 * started, i.e. the order waits for confirmation, is backordered, or is confirmed while every article is still in
 * stock (no withdrawal request accepted yet). Once goods were taken from stock, a return is handled by an
 * administrator.
 */
export function evaluateArticleOrderWithdrawal(
  status: ArticleOrderStatus,
  requests: Array<{ status: InventoryWithdrawalRequestStatus | string }>,
): ArticleOrderWithdrawalDecision {
  if (
    status === ArticleOrderStatus.SHIPPED ||
    status === ArticleOrderStatus.PARTIALLY_REJECTED ||
    (status === ArticleOrderStatus.CONFIRMED &&
      requests.some((request) => request.status === InventoryWithdrawalRequestStatus.ACCEPTED))
  ) {
    return {
      canWithdraw: false,
      phase: 'fulfillment_started',
      reason: 'Fulfilment has started: articles were already taken from stock',
    };
  }

  if (!ARTICLE_ORDER_WITHDRAWABLE_STATUSES.includes(status)) {
    return { canWithdraw: false, phase: 'not_eligible', reason: 'The order is closed' };
  }

  return { canWithdraw: true, phase: 'unfulfilled' };
}
