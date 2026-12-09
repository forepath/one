import { of, throwError } from 'rxjs';

import type { ShopService } from '../../services/shop.service';

import {
  loadArticleOrdersSummarySuccess,
  withdrawArticleOrder,
  withdrawArticleOrderFailure,
  withdrawArticleOrderSuccess,
} from './shop.actions';
import { loadArticleOrdersSummary$, withdrawArticleOrder$ } from './shop.effects';

describe('shop effects (withdrawal)', () => {
  const response = {
    id: 'o1',
    status: 'withdrawn',
    withdrawalResult: { invoiceOutcome: 'credited', paymentRefundStatus: 'pending' },
  } as never;

  it('withdraws an article order', (done) => {
    const service = { withdrawArticleOrder: jest.fn(() => of(response)) } as unknown as ShopService;

    withdrawArticleOrder$(of(withdrawArticleOrder({ id: 'o1' })), service).subscribe((action) => {
      expect(service.withdrawArticleOrder).toHaveBeenCalledWith('o1');
      expect(action).toEqual(withdrawArticleOrderSuccess({ response }));
      done();
    });
  });

  it('reports the API message when the order is no longer withdrawable', (done) => {
    const service = {
      withdrawArticleOrder: jest.fn(() => throwError(() => ({ error: { message: 'Fulfilment already started' } }))),
    } as unknown as ShopService;

    withdrawArticleOrder$(of(withdrawArticleOrder({ id: 'o1' })), service).subscribe((action) => {
      expect(action).toEqual(withdrawArticleOrderFailure({ error: 'Fulfilment already started' }));
      done();
    });
  });

  it('reloads the orders summary after a withdrawal (like after a cancellation)', (done) => {
    const summary = { total: 1, open: 0, pendingConfirmation: 0, backordered: 0 };
    const service = { getArticleOrdersSummary: jest.fn(() => of(summary)) } as unknown as ShopService;

    loadArticleOrdersSummary$(of(withdrawArticleOrderSuccess({ response })), service).subscribe((action) => {
      expect(action).toEqual(loadArticleOrdersSummarySuccess({ summary }));
      done();
    });
  });
});
