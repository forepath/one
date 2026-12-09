import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { ArticleOrderStatus } from '../constants/shop.constants';

import { evaluateArticleOrderWithdrawal } from './article-order-withdrawal.util';

const pending = { status: InventoryWithdrawalRequestStatus.PENDING };
const accepted = { status: InventoryWithdrawalRequestStatus.ACCEPTED };

describe('evaluateArticleOrderWithdrawal', () => {
  it.each([ArticleOrderStatus.PENDING_CONFIRMATION, ArticleOrderStatus.BACKORDERED])(
    'allows %s orders (nothing invoiced or withdrawn)',
    (status) => {
      expect(evaluateArticleOrderWithdrawal(status, [])).toEqual({ canWithdraw: true, phase: 'unfulfilled' });
    },
  );

  it('allows confirmed orders while every article is still in stock', () => {
    expect(evaluateArticleOrderWithdrawal(ArticleOrderStatus.CONFIRMED, [pending, pending]).canWithdraw).toBe(true);
  });

  it('refuses once an article was taken from stock (fulfilment started)', () => {
    expect(evaluateArticleOrderWithdrawal(ArticleOrderStatus.CONFIRMED, [pending, accepted])).toEqual(
      expect.objectContaining({ canWithdraw: false, phase: 'fulfillment_started' }),
    );
    expect(evaluateArticleOrderWithdrawal(ArticleOrderStatus.SHIPPED, [accepted]).phase).toBe('fulfillment_started');
    expect(evaluateArticleOrderWithdrawal(ArticleOrderStatus.PARTIALLY_REJECTED, []).phase).toBe('fulfillment_started');
  });

  it.each([ArticleOrderStatus.DECLINED, ArticleOrderStatus.CANCELLED, ArticleOrderStatus.WITHDRAWN])(
    'refuses closed orders (%s)',
    (status) => {
      expect(evaluateArticleOrderWithdrawal(status, [])).toEqual(
        expect.objectContaining({ canWithdraw: false, phase: 'not_eligible' }),
      );
    },
  );
});
