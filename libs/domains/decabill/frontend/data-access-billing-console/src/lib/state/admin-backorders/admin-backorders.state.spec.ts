import { of, throwError } from 'rxjs';

import {
  adminBackordersReducer,
  initialAdminBackordersState,
  loadAdminBackorders,
  loadAdminBackordersSuccess,
  mutateAdminBackorder,
  mutateAdminBackorderFailure,
  mutateAdminBackorderSuccess,
  runAdminBackordersBulkRetry,
} from './admin-backorders.state';

describe('adminBackordersReducer', () => {
  const plan = { kind: 'plan', id: 'b1', status: 'pending', title: 'Basic' } as never;
  const article = { kind: 'article', id: 'o1', status: 'backordered', title: 'Widget' } as never;

  it('keeps the last query and the loaded page', () => {
    let state = adminBackordersReducer(
      initialAdminBackordersState,
      loadAdminBackorders({ params: { kind: 'plan', limit: 25, offset: 0 } }),
    );

    expect(state.loading).toBe(true);
    expect(state.params).toEqual({ kind: 'plan', limit: 25, offset: 0 });

    state = adminBackordersReducer(state, loadAdminBackordersSuccess({ page: { items: [plan, article], total: 2 } }));
    expect(state.loading).toBe(false);
    expect(state.items).toEqual([plan, article]);
    expect(state.total).toBe(2);
  });

  it('tracks a running action and its error', () => {
    let state = adminBackordersReducer(
      initialAdminBackordersState,
      mutateAdminBackorder({ mutation: { kind: 'retryPlan', id: 'b1' } }),
    );

    expect(state.mutating).toBe(true);

    state = adminBackordersReducer(
      state,
      mutateAdminBackorderFailure({ kind: 'retryPlan', id: 'b1', error: 'Backorder is being fulfilled' }),
    );
    expect(state.mutating).toBe(false);
    expect(state.mutationError).toBe('Backorder is being fulfilled');

    state = adminBackordersReducer(state, mutateAdminBackorder({ mutation: { kind: 'cancelPlan', id: 'b1' } }));
    expect(state.mutationError).toBeNull();

    state = adminBackordersReducer(
      state,
      mutateAdminBackorderSuccess({ kind: 'cancelPlan', id: 'b1', outcome: null, bulk: null }),
    );
    expect(state.mutating).toBe(false);
  });
});

describe('runAdminBackordersBulkRetry', () => {
  it('retries plan and article rows and reports each row', (done) => {
    const plan = { kind: 'plan', id: 'b1' } as never;
    const article = { kind: 'article', id: 'o1' } as never;
    const denied = { kind: 'article', id: 'o2' } as never;
    const backorders = {
      retryBackorder: jest.fn(() => of({ status: 'fulfilled', failureReason: null })),
    };
    const articleOrders = {
      retry: jest.fn((id: string) =>
        id === 'o1'
          ? throwError(() => ({ status: 409, error: { message: 'Not backordered' } }))
          : throwError(() => ({ status: 403 })),
      ),
    };

    runAdminBackordersBulkRetry({ backorders, articleOrders } as never, [plan, article, denied]).subscribe((result) => {
      expect(backorders.retryBackorder).toHaveBeenCalledWith('b1');
      expect(articleOrders.retry).toHaveBeenCalledWith('o1');
      expect(result.succeeded).toEqual([plan]);
      expect(result.failed).toEqual([article]);
      expect(result.denied).toEqual([denied]);
      expect(result.results.map((r) => r.outcome)).toEqual(['succeeded', 'failed', 'denied']);
      expect(result.results[1].error).toBe('Not backordered');
      done();
    });
  });
});
