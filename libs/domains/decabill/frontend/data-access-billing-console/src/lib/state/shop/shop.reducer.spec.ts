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
