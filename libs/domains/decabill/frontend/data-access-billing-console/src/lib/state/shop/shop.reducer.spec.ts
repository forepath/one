import {
  cancelArticleOrderSuccess,
  loadArticleOrdersSuccess,
  loadDeliveryAddressesSuccess,
  loadShopPlanArticles,
  loadShopPlanArticlesSuccess,
  mutateDeliveryAddress,
  mutateDeliveryAddressFailure,
  placeArticleOrder,
  placeArticleOrderFailure,
  placeArticleOrderSuccess,
  withdrawArticleOrder,
  withdrawArticleOrderFailure,
  withdrawArticleOrderSuccess,
} from './shop.actions';
import { initialShopState, shopReducer } from './shop.reducer';

describe('shopReducer', () => {
  const order = { id: 'o1', status: 'pending_confirmation' } as never;

  it('tracks placing an order and its result', () => {
    let state = shopReducer(initialShopState, placeArticleOrder({ dto: { lines: [] } }));

    expect(state.placing).toBe(true);
    state = shopReducer(state, placeArticleOrderSuccess({ order }));
    expect(state).toEqual(expect.objectContaining({ placing: false, placedOrder: order }));
    state = shopReducer(state, placeArticleOrderFailure({ error: 'Not enough stock: Router' }));
    expect(state.placeError).toBe('Not enough stock: Router');
  });

  it('replaces a cancelled order in the loaded page', () => {
    const loaded = shopReducer(initialShopState, loadArticleOrdersSuccess({ page: { items: [order], total: 1 } }));
    const cancelled = shopReducer(
      loaded,
      cancelArticleOrderSuccess({ order: { id: 'o1', status: 'cancelled' } as never }),
    );

    expect(cancelled.orders[0]?.status).toBe('cancelled');
  });

  it('tracks a withdrawal and replaces the withdrawn order in the loaded page', () => {
    const loaded = shopReducer(initialShopState, loadArticleOrdersSuccess({ page: { items: [order], total: 1 } }));
    let state = shopReducer(loaded, withdrawArticleOrder({ id: 'o1' }));

    expect(state.withdrawing).toBe(true);
    state = shopReducer(
      state,
      withdrawArticleOrderSuccess({
        response: {
          id: 'o1',
          status: 'withdrawn',
          withdrawnAt: '2026-12-09T10:00:00.000Z',
          withdrawalResult: { invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' },
        } as never,
      }),
    );
    expect(state.withdrawing).toBe(false);
    expect(state.orders[0]?.status).toBe('withdrawn');
    expect(state.orders[0]?.withdrawnAt).toBe('2026-12-09T10:00:00.000Z');

    state = shopReducer(state, withdrawArticleOrder({ id: 'o1' }));
    state = shopReducer(state, withdrawArticleOrderFailure({ error: 'Fulfilment already started' }));
    expect(state).toEqual(
      expect.objectContaining({ withdrawing: false, ordersMutationError: 'Fulfilment already started' }),
    );
    // A failed withdrawal is not a list load error (no page-top alert).
    expect(state.ordersError).toBeNull();
  });

  it('keeps plan articles per plan', () => {
    let state = shopReducer(initialShopState, loadShopPlanArticles({ planId: 'p1' }));

    expect(state.planArticlesLoading['p1']).toBe(true);
    state = shopReducer(
      state,
      loadShopPlanArticlesSuccess({
        planArticles: {
          planId: 'p1',
          requiresDeliveryAddress: true,
          stockStatus: 'in_stock',
          orderHandling: 'instant',
          articles: [],
        },
      }),
    );
    expect(state.planArticles['p1']?.requiresDeliveryAddress).toBe(true);
    expect(state.planArticlesLoading['p1']).toBe(false);
  });

  it('tracks delivery address completeness and saving', () => {
    let state = shopReducer(
      initialShopState,
      loadDeliveryAddressesSuccess({ response: { items: [], isComplete: true } }),
    );

    expect(state).toEqual(expect.objectContaining({ deliveryAddressesComplete: true, deliveryAddressesLoaded: true }));
    state = shopReducer(state, mutateDeliveryAddress({ mutation: { kind: 'delete', id: 'd1' } }));
    expect(state.deliveryAddressSaving).toBe(true);
    state = shopReducer(state, mutateDeliveryAddressFailure({ error: 'nope' }));
    expect(state).toEqual(expect.objectContaining({ deliveryAddressSaving: false, deliveryAddressesError: 'nope' }));
  });
});
