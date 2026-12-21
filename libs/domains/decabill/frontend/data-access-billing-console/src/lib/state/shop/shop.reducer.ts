import { createReducer, on } from '@ngrx/store';

import type {
  ArticleOrder,
  ArticleOrdersSummary,
  DeliveryAddress,
  ShopArticle,
  ShopPlanArticles,
} from '../../types/shop.types';

import {
  cancelArticleOrder,
  cancelArticleOrderFailure,
  cancelArticleOrderSuccess,
  clearPlacedArticleOrder,
  loadArticleOrders,
  loadArticleOrdersFailure,
  loadArticleOrdersSuccess,
  loadArticleOrdersSummarySuccess,
  loadDeliveryAddresses,
  loadDeliveryAddressesFailure,
  loadDeliveryAddressesSuccess,
  loadShopArticle,
  loadShopArticleFailure,
  loadShopArticleSuccess,
  loadShopArticles,
  loadShopArticlesFailure,
  loadShopArticlesSuccess,
  loadShopPlanArticles,
  loadShopPlanArticlesFailure,
  loadShopPlanArticlesSuccess,
  mutateDeliveryAddress,
  mutateDeliveryAddressFailure,
  mutateDeliveryAddressSuccess,
  placeArticleOrder,
  placeArticleOrderFailure,
  placeArticleOrderSuccess,
  withdrawArticleOrder,
  withdrawArticleOrderFailure,
  withdrawArticleOrderSuccess,
} from './shop.actions';

export interface ShopState {
  articles: ShopArticle[];
  articlesTotal: number;
  articlesLoading: boolean;
  articlesError: string | null;
  selectedArticle: ShopArticle | null;
  selectedArticleLoading: boolean;
  /** Article presentation per plan id (plan order flow). */
  planArticles: Record<string, ShopPlanArticles>;
  planArticlesLoading: Record<string, boolean>;
  orders: ArticleOrder[];
  ordersTotal: number;
  ordersLoading: boolean;
  ordersError: string | null;
  /** Failure of the last cancel / withdraw (toast); `ordersError` is for the order list load only. */
  ordersMutationError: string | null;
  ordersSummary: ArticleOrdersSummary | null;
  placing: boolean;
  placeError: string | null;
  /** Last order placed in this session (order modal success step). */
  placedOrder: ArticleOrder | null;
  canceling: boolean;
  withdrawing: boolean;
  deliveryAddresses: DeliveryAddress[];
  deliveryAddressesComplete: boolean;
  deliveryAddressesLoaded: boolean;
  deliveryAddressesLoading: boolean;
  deliveryAddressSaving: boolean;
  deliveryAddressesError: string | null;
}

export const initialShopState: ShopState = {
  articles: [],
  articlesTotal: 0,
  articlesLoading: false,
  articlesError: null,
  selectedArticle: null,
  selectedArticleLoading: false,
  planArticles: {},
  planArticlesLoading: {},
  orders: [],
  ordersTotal: 0,
  ordersLoading: false,
  ordersError: null,
  ordersMutationError: null,
  ordersSummary: null,
  placing: false,
  placeError: null,
  placedOrder: null,
  canceling: false,
  withdrawing: false,
  deliveryAddresses: [],
  deliveryAddressesComplete: false,
  deliveryAddressesLoaded: false,
  deliveryAddressesLoading: false,
  deliveryAddressSaving: false,
  deliveryAddressesError: null,
};

function replaceOrder(orders: ArticleOrder[], order: ArticleOrder): ArticleOrder[] {
  return orders.some((existing) => existing.id === order.id)
    ? orders.map((existing) => (existing.id === order.id ? order : existing))
    : orders;
}

export const shopReducer = createReducer(
  initialShopState,
  on(loadShopArticles, (state) => ({ ...state, articlesLoading: true, articlesError: null })),
  on(loadShopArticlesSuccess, (state, { page }) => ({
    ...state,
    articles: page.items,
    articlesTotal: page.total,
    articlesLoading: false,
  })),
  on(loadShopArticlesFailure, (state, { error }) => ({ ...state, articlesLoading: false, articlesError: error })),
  on(loadShopArticle, (state) => ({ ...state, selectedArticleLoading: true, articlesError: null })),
  on(loadShopArticleSuccess, (state, { article }) => ({
    ...state,
    selectedArticle: article,
    selectedArticleLoading: false,
    articles: state.articles.map((existing) => (existing.id === article.id ? article : existing)),
  })),
  on(loadShopArticleFailure, (state, { error }) => ({ ...state, selectedArticleLoading: false, articlesError: error })),
  on(loadShopPlanArticles, (state, { planId }) => ({
    ...state,
    planArticlesLoading: { ...state.planArticlesLoading, [planId]: true },
  })),
  on(loadShopPlanArticlesSuccess, (state, { planArticles }) => ({
    ...state,
    planArticles: { ...state.planArticles, [planArticles.planId]: planArticles },
    planArticlesLoading: { ...state.planArticlesLoading, [planArticles.planId]: false },
  })),
  on(loadShopPlanArticlesFailure, (state, { planId }) => ({
    ...state,
    planArticlesLoading: { ...state.planArticlesLoading, [planId]: false },
  })),
  on(loadArticleOrders, (state) => ({ ...state, ordersLoading: true, ordersError: null })),
  on(loadArticleOrdersSuccess, (state, { page }) => ({
    ...state,
    orders: page.items,
    ordersTotal: page.total,
    ordersLoading: false,
  })),
  on(loadArticleOrdersFailure, (state, { error }) => ({ ...state, ordersLoading: false, ordersError: error })),
  on(loadArticleOrdersSummarySuccess, (state, { summary }) => ({ ...state, ordersSummary: summary })),
  on(placeArticleOrder, (state) => ({ ...state, placing: true, placeError: null, placedOrder: null })),
  on(placeArticleOrderSuccess, (state, { order }) => ({ ...state, placing: false, placedOrder: order })),
  on(placeArticleOrderFailure, (state, { error }) => ({ ...state, placing: false, placeError: error })),
  on(clearPlacedArticleOrder, (state) => ({ ...state, placedOrder: null, placeError: null })),
  on(cancelArticleOrder, (state) => ({ ...state, canceling: true, ordersMutationError: null })),
  on(cancelArticleOrderSuccess, (state, { order }) => ({
    ...state,
    canceling: false,
    orders: replaceOrder(state.orders, order),
  })),
  on(cancelArticleOrderFailure, (state, { error }) => ({ ...state, canceling: false, ordersMutationError: error })),
  on(withdrawArticleOrder, (state) => ({ ...state, withdrawing: true, ordersMutationError: null })),
  on(withdrawArticleOrderSuccess, (state, { response }) => ({
    ...state,
    withdrawing: false,
    orders: replaceOrder(state.orders, response),
  })),
  on(withdrawArticleOrderFailure, (state, { error }) => ({
    ...state,
    withdrawing: false,
    ordersMutationError: error,
  })),
  on(loadDeliveryAddresses, (state) => ({ ...state, deliveryAddressesLoading: true, deliveryAddressesError: null })),
  on(loadDeliveryAddressesSuccess, (state, { response }) => ({
    ...state,
    deliveryAddresses: response.items,
    deliveryAddressesComplete: response.isComplete,
    deliveryAddressesLoaded: true,
    deliveryAddressesLoading: false,
  })),
  on(loadDeliveryAddressesFailure, (state, { error }) => ({
    ...state,
    deliveryAddressesLoading: false,
    deliveryAddressesError: error,
  })),
  on(mutateDeliveryAddress, (state) => ({ ...state, deliveryAddressSaving: true, deliveryAddressesError: null })),
  on(mutateDeliveryAddressSuccess, (state) => ({ ...state, deliveryAddressSaving: false })),
  on(mutateDeliveryAddressFailure, (state, { error }) => ({
    ...state,
    deliveryAddressSaving: false,
    deliveryAddressesError: error,
  })),
);
