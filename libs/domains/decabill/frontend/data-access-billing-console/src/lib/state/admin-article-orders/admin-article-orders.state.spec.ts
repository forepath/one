import { of, throwError } from 'rxjs';

import type { AdminArticleOrdersService } from '../../services/shop.service';

import {
  adminArticleOrdersReducer,
  initialAdminArticleOrdersState,
  loadAdminArticleOrdersSuccess,
  loadAdminArticleOrdersSummary$,
  loadAdminArticleOrdersSummarySuccess,
  withdrawAdminArticleOrder,
  withdrawAdminArticleOrder$,
  withdrawAdminArticleOrderFailure,
  clearAdminArticleOrdersMutationError,
  withdrawAdminArticleOrderSuccess,
} from './admin-article-orders.state';

describe('admin article orders state (withdrawal)', () => {
  const response = {
    id: 'o1',
    status: 'withdrawn',
    withdrawnAt: '2026-12-09T10:00:00.000Z',
    withdrawalResult: { invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' },
  } as never;

  it('tracks a withdrawal with the decision flag and replaces the row', () => {
    const loaded = adminArticleOrdersReducer(
      initialAdminArticleOrdersState,
      loadAdminArticleOrdersSuccess({ page: { items: [{ id: 'o1', status: 'confirmed' } as never], total: 1 } }),
    );
    let state = adminArticleOrdersReducer(loaded, withdrawAdminArticleOrder({ id: 'o1', note: null }));

    expect(state.deciding).toBe(true);
    state = adminArticleOrdersReducer(state, withdrawAdminArticleOrderSuccess({ response }));
    expect(state.deciding).toBe(false);
    expect(state.items[0]?.status).toBe('withdrawn');

    state = adminArticleOrdersReducer(state, withdrawAdminArticleOrder({ id: 'o1' }));
    state = adminArticleOrdersReducer(state, withdrawAdminArticleOrderFailure({ error: 'Not withdrawable' }));
    expect(state).toEqual(expect.objectContaining({ deciding: false, error: null, mutationError: 'Not withdrawable' }));
    expect(adminArticleOrdersReducer(state, clearAdminArticleOrdersMutationError()).mutationError).toBeNull();
  });

  it('withdraws with the note', (done) => {
    const service = { withdraw: jest.fn(() => of(response)) } as unknown as AdminArticleOrdersService;

    withdrawAdminArticleOrder$(of(withdrawAdminArticleOrder({ id: 'o1', note: 'Letter' })), service).subscribe(
      (action) => {
        expect(service.withdraw).toHaveBeenCalledWith('o1', 'Letter');
        expect(action).toEqual(withdrawAdminArticleOrderSuccess({ response }));
        done();
      },
    );
  });

  it('reports the API message on failure', (done) => {
    const service = {
      withdraw: jest.fn(() => throwError(() => ({ error: { message: 'Fulfilment already started' } }))),
    } as unknown as AdminArticleOrdersService;

    withdrawAdminArticleOrder$(of(withdrawAdminArticleOrder({ id: 'o1' })), service).subscribe((action) => {
      expect(action).toEqual(withdrawAdminArticleOrderFailure({ error: 'Fulfilment already started' }));
      done();
    });
  });

  it('reloads the summary after a withdrawal', (done) => {
    const summary = { total: 1, open: 0, pendingConfirmation: 0, backordered: 0 };
    const service = { summary: jest.fn(() => of(summary)) } as unknown as AdminArticleOrdersService;

    loadAdminArticleOrdersSummary$(of(withdrawAdminArticleOrderSuccess({ response })), service).subscribe((action) => {
      expect(action).toEqual(loadAdminArticleOrdersSummarySuccess({ summary }));
      done();
    });
  });
});
