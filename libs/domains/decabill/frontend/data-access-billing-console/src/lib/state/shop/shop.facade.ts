import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { map, type Observable } from 'rxjs';

import type {
  ArticleOrdersListParams,
  CreateArticleOrderDto,
  DeliveryAddressInput,
  ShopArticlesListParams,
} from '../../types/shop.types';

import {
  cancelArticleOrder,
  clearPlacedArticleOrder,
  loadArticleOrders,
  loadArticleOrdersSummary,
  loadDeliveryAddresses,
  loadShopArticle,
  loadShopArticles,
  loadShopPlanArticles,
  mutateDeliveryAddress,
  mutateDeliveryAddressFailure,
  mutateDeliveryAddressSuccess,
  placeArticleOrder,
  placeArticleOrderFailure,
  placeArticleOrderSuccess,
  withdrawArticleOrder,
  withdrawArticleOrderSuccess,
} from './shop.actions';
import {
  selectArticleOrderCanceling,
  selectArticleOrderPlaceError,
  selectArticleOrderPlacing,
  selectArticleOrders,
  selectArticleOrdersError,
  selectArticleOrdersMutationError,
  selectArticleOrdersLoading,
  selectArticleOrdersSummary,
  selectArticleOrdersTotal,
  selectArticleOrderWithdrawing,
  selectDefaultDeliveryAddress,
  selectDeliveryAddresses,
  selectDeliveryAddressesComplete,
  selectDeliveryAddressesError,
  selectDeliveryAddressesLoaded,
  selectDeliveryAddressesLoading,
  selectDeliveryAddressSaving,
  selectPlacedArticleOrder,
  selectShopArticles,
  selectShopArticlesError,
  selectShopArticlesLoading,
  selectShopArticlesTotal,
  selectShopPlanArticles,
  selectShopPlanArticlesLoading,
  selectShopSelectedArticle,
  selectShopSelectedArticleLoading,
} from './shop.selectors';

/** Customer shop: catalog, article orders and delivery addresses. */
@Injectable({
  providedIn: 'root',
})
export class ShopFacade {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);

  readonly articles$ = this.store.select(selectShopArticles);
  readonly articlesTotal$ = this.store.select(selectShopArticlesTotal);
  readonly articlesLoading$ = this.store.select(selectShopArticlesLoading);
  readonly articlesError$ = this.store.select(selectShopArticlesError);
  readonly selectedArticle$ = this.store.select(selectShopSelectedArticle);
  readonly selectedArticleLoading$ = this.store.select(selectShopSelectedArticleLoading);
  readonly orders$ = this.store.select(selectArticleOrders);
  readonly ordersTotal$ = this.store.select(selectArticleOrdersTotal);
  readonly ordersLoading$ = this.store.select(selectArticleOrdersLoading);
  readonly ordersError$ = this.store.select(selectArticleOrdersError);
  /** Failure of the last cancel / withdraw (`ordersError$` covers the list load only). */
  readonly ordersMutationError$ = this.store.select(selectArticleOrdersMutationError);
  readonly ordersSummary$ = this.store.select(selectArticleOrdersSummary);
  readonly placing$ = this.store.select(selectArticleOrderPlacing);
  readonly placeError$ = this.store.select(selectArticleOrderPlaceError);
  readonly placedOrder$ = this.store.select(selectPlacedArticleOrder);
  readonly canceling$ = this.store.select(selectArticleOrderCanceling);
  readonly withdrawing$ = this.store.select(selectArticleOrderWithdrawing);
  readonly deliveryAddresses$ = this.store.select(selectDeliveryAddresses);
  readonly defaultDeliveryAddress$ = this.store.select(selectDefaultDeliveryAddress);
  readonly deliveryAddressesComplete$ = this.store.select(selectDeliveryAddressesComplete);
  readonly deliveryAddressesLoaded$ = this.store.select(selectDeliveryAddressesLoaded);
  readonly deliveryAddressesLoading$ = this.store.select(selectDeliveryAddressesLoading);
  readonly deliveryAddressSaving$ = this.store.select(selectDeliveryAddressSaving);
  readonly deliveryAddressesError$ = this.store.select(selectDeliveryAddressesError);

  /** Emits after a placed order succeeded / failed (modals close or show the error). */
  readonly orderPlaced$ = this.actions$.pipe(ofType(placeArticleOrderSuccess, placeArticleOrderFailure));
  /** Emits the response of every successful withdrawal (order and what happened to its invoice). */
  readonly orderWithdrawn$ = this.actions$.pipe(
    ofType(withdrawArticleOrderSuccess),
    map(({ response }) => response),
  );
  /** Emits after a delivery address mutation succeeded / failed. */
  readonly deliveryAddressMutated$ = this.actions$.pipe(
    ofType(mutateDeliveryAddressSuccess, mutateDeliveryAddressFailure),
  );

  planArticles$(planId: string) {
    return this.store.select(selectShopPlanArticles(planId));
  }

  planArticlesLoading$(planId: string): Observable<boolean> {
    return this.store.select(selectShopPlanArticlesLoading(planId));
  }

  loadArticles(params?: ShopArticlesListParams): void {
    this.store.dispatch(loadShopArticles({ params }));
  }

  loadArticle(id: string): void {
    this.store.dispatch(loadShopArticle({ id }));
  }

  loadPlanArticles(planId: string): void {
    this.store.dispatch(loadShopPlanArticles({ planId }));
  }

  loadOrders(params?: ArticleOrdersListParams): void {
    this.store.dispatch(loadArticleOrders({ params }));
  }

  loadOrdersSummary(): void {
    this.store.dispatch(loadArticleOrdersSummary());
  }

  placeOrder(dto: CreateArticleOrderDto): void {
    this.store.dispatch(placeArticleOrder({ dto }));
  }

  clearPlacedOrder(): void {
    this.store.dispatch(clearPlacedArticleOrder());
  }

  cancelOrder(id: string): void {
    this.store.dispatch(cancelArticleOrder({ id }));
  }

  /** Statutory withdrawal (until fulfilment started). */
  withdrawOrder(id: string): void {
    this.store.dispatch(withdrawArticleOrder({ id }));
  }

  loadDeliveryAddresses(): void {
    this.store.dispatch(loadDeliveryAddresses());
  }

  createDeliveryAddress(dto: DeliveryAddressInput): void {
    this.store.dispatch(mutateDeliveryAddress({ mutation: { kind: 'create', dto } }));
  }

  updateDeliveryAddress(id: string, dto: DeliveryAddressInput): void {
    this.store.dispatch(mutateDeliveryAddress({ mutation: { kind: 'update', id, dto } }));
  }

  setDefaultDeliveryAddress(id: string): void {
    this.store.dispatch(mutateDeliveryAddress({ mutation: { kind: 'setDefault', id } }));
  }

  deleteDeliveryAddress(id: string): void {
    this.store.dispatch(mutateDeliveryAddress({ mutation: { kind: 'delete', id } }));
  }
}
