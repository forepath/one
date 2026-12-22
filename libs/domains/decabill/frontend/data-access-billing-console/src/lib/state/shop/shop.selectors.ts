import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { ShopState } from './shop.reducer';

export const selectShopState = createFeatureSelector<ShopState>('shop');

export const selectShopArticles = createSelector(selectShopState, (state) => state.articles);
export const selectShopArticlesTotal = createSelector(selectShopState, (state) => state.articlesTotal);
export const selectShopArticlesLoading = createSelector(selectShopState, (state) => state.articlesLoading);
export const selectShopArticlesError = createSelector(selectShopState, (state) => state.articlesError);
export const selectShopSelectedArticle = createSelector(selectShopState, (state) => state.selectedArticle);
export const selectShopSelectedArticleLoading = createSelector(
  selectShopState,
  (state) => state.selectedArticleLoading,
);
export const selectShopPlanArticles = (planId: string) =>
  createSelector(selectShopState, (state) => state.planArticles[planId] ?? null);
export const selectShopPlanArticlesLoading = (planId: string) =>
  createSelector(selectShopState, (state) => state.planArticlesLoading[planId] === true);
export const selectArticleOrders = createSelector(selectShopState, (state) => state.orders);
export const selectArticleOrdersTotal = createSelector(selectShopState, (state) => state.ordersTotal);
export const selectArticleOrdersLoading = createSelector(selectShopState, (state) => state.ordersLoading);
export const selectArticleOrdersError = createSelector(selectShopState, (state) => state.ordersError);

export const selectArticleOrdersMutationError = createSelector(selectShopState, (state) => state.ordersMutationError);
export const selectArticleOrdersSummary = createSelector(selectShopState, (state) => state.ordersSummary);
export const selectArticleOrderPlacing = createSelector(selectShopState, (state) => state.placing);
export const selectArticleOrderPlaceError = createSelector(selectShopState, (state) => state.placeError);
export const selectPlacedArticleOrder = createSelector(selectShopState, (state) => state.placedOrder);
export const selectArticleOrderCanceling = createSelector(selectShopState, (state) => state.canceling);
export const selectArticleOrderWithdrawing = createSelector(selectShopState, (state) => state.withdrawing);
export const selectDeliveryAddresses = createSelector(selectShopState, (state) => state.deliveryAddresses);
export const selectDefaultDeliveryAddress = createSelector(
  selectShopState,
  (state) => state.deliveryAddresses.find((address) => address.isDefault) ?? null,
);
export const selectDeliveryAddressesComplete = createSelector(
  selectShopState,
  (state) => state.deliveryAddressesComplete,
);
export const selectDeliveryAddressesLoaded = createSelector(selectShopState, (state) => state.deliveryAddressesLoaded);
export const selectDeliveryAddressesLoading = createSelector(
  selectShopState,
  (state) => state.deliveryAddressesLoading,
);
export const selectDeliveryAddressSaving = createSelector(selectShopState, (state) => state.deliveryAddressSaving);
export const selectDeliveryAddressesError = createSelector(selectShopState, (state) => state.deliveryAddressesError);
