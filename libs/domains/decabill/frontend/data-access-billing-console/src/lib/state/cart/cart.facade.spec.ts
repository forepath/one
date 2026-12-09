import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Subject } from 'rxjs';

import type { Cart } from '../../types/cart.types';

import {
  addCartItem,
  addCartItemFailure,
  addCartItemSuccess,
  applyCartPromotionCode,
  checkoutCart,
  removeCartPromotionCode,
  setCartPanelOpen,
  toggleCartPanel,
  updateCart,
  updateCartItem,
} from './cart.actions';
import { CartFacade } from './cart.facade';
import { initialCartState } from './cart.reducer';

describe('CartFacade', () => {
  let facade: CartFacade;
  let store: MockStore;
  let actions$: Subject<Action>;
  const cart = { id: 'c1', revision: 2, count: 3, items: [] } as unknown as Cart;

  beforeEach(() => {
    actions$ = new Subject<Action>();
    TestBed.configureTestingModule({
      providers: [
        CartFacade,
        provideMockActions(() => actions$),
        provideMockStore({ initialState: { cart: { ...initialCartState, cart, count: 3, panelOpen: true } } }),
      ],
    });
    facade = TestBed.inject(CartFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('exposes the slice', async () => {
    expect(await firstValueFrom(facade.cart$)).toBe(cart);
    expect(await firstValueFrom(facade.count$)).toBe(3);
    expect(await firstValueFrom(facade.panelOpen$)).toBe(true);
    expect(await firstValueFrom(facade.mutating$)).toBe(false);
  });

  it('dispatches the line changes', () => {
    facade.addArticle('a1', 2);
    facade.addPlan({ planId: 'p1', addonIds: ['x'] });
    facade.updateItem('i1', { quantity: 4 });
    facade.updateCart({ customerNote: 'Hi' });

    expect(store.dispatch).toHaveBeenCalledWith(
      addCartItem({ dto: { kind: 'article', articleId: 'a1', quantity: 2 } }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(addCartItem({ dto: { kind: 'plan', planId: 'p1', addonIds: ['x'] } }));
    expect(store.dispatch).toHaveBeenCalledWith(updateCartItem({ id: 'i1', dto: { quantity: 4 } }));
    expect(store.dispatch).toHaveBeenCalledWith(updateCart({ dto: { customerNote: 'Hi' } }));
  });

  it('dispatches codes, checkout and the sidebar state', () => {
    facade.applyCode('SPRING');
    facade.applyCode('SPRING', 'keep_existing');
    facade.removeCode('i1');
    facade.checkout({ revision: 2, acceptLegal: true });
    facade.open();
    facade.toggle();

    expect(store.dispatch).toHaveBeenCalledWith(applyCartPromotionCode({ dto: { code: 'SPRING' } }));
    expect(store.dispatch).toHaveBeenCalledWith(
      applyCartPromotionCode({ dto: { code: 'SPRING', conflictResolution: 'keep_existing' } }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(removeCartPromotionCode({ itemId: 'i1' }));
    expect(store.dispatch).toHaveBeenCalledWith(checkoutCart({ dto: { revision: 2, acceptLegal: true } }));
    expect(store.dispatch).toHaveBeenCalledWith(setCartPanelOpen({ open: true }));
    expect(store.dispatch).toHaveBeenCalledWith(toggleCartPanel());
  });

  it('reports added lines and add results', async () => {
    const added = firstValueFrom(facade.itemAdded$);
    const results: Array<{ error: string | null }> = [];

    facade.addItemResult$.subscribe((result) => results.push(result));
    actions$.next(addCartItemSuccess({ cart }));
    actions$.next(addCartItemFailure({ error: 'Invalid configuration' }));

    expect(await added).toBe(cart);
    expect(results).toEqual([{ error: null }, { error: 'Invalid configuration' }]);
  });
});
