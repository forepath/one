import { createAction, props } from '@ngrx/store';

import type {
  ArticleOrder,
  ArticleOrdersListParams,
  ArticleOrdersPage,
  ArticleOrdersSummary,
  ArticleOrderWithdrawResponse,
  CreateArticleOrderDto,
  DeliveryAddress,
  DeliveryAddressesResponse,
  DeliveryAddressInput,
  ShopArticle,
  ShopArticlesListParams,
  ShopArticlesPage,
  ShopPlanArticles,
} from '../../types/shop.types';

// ---- Catalog ----

export const loadShopArticles = createAction('[Shop] Load Articles', props<{ params?: ShopArticlesListParams }>());
export const loadShopArticlesSuccess = createAction(
  '[Shop] Load Articles Success',
  props<{ page: ShopArticlesPage }>(),
);
export const loadShopArticlesFailure = createAction('[Shop] Load Articles Failure', props<{ error: string }>());

export const loadShopArticle = createAction('[Shop] Load Article', props<{ id: string }>());
export const loadShopArticleSuccess = createAction('[Shop] Load Article Success', props<{ article: ShopArticle }>());
export const loadShopArticleFailure = createAction('[Shop] Load Article Failure', props<{ error: string }>());

export const loadShopPlanArticles = createAction('[Shop] Load Plan Articles', props<{ planId: string }>());
export const loadShopPlanArticlesSuccess = createAction(
  '[Shop] Load Plan Articles Success',
  props<{ planArticles: ShopPlanArticles }>(),
);
export const loadShopPlanArticlesFailure = createAction(
  '[Shop] Load Plan Articles Failure',
  props<{ planId: string; error: string }>(),
);

// ---- Article orders ----

export const loadArticleOrders = createAction(
  '[Shop] Load Article Orders',
  props<{ params?: ArticleOrdersListParams }>(),
);
export const loadArticleOrdersSuccess = createAction(
  '[Shop] Load Article Orders Success',
  props<{ page: ArticleOrdersPage }>(),
);
export const loadArticleOrdersFailure = createAction('[Shop] Load Article Orders Failure', props<{ error: string }>());

export const loadArticleOrdersSummary = createAction('[Shop] Load Article Orders Summary');
export const loadArticleOrdersSummarySuccess = createAction(
  '[Shop] Load Article Orders Summary Success',
  props<{ summary: ArticleOrdersSummary }>(),
);
export const loadArticleOrdersSummaryFailure = createAction(
  '[Shop] Load Article Orders Summary Failure',
  props<{ error: string }>(),
);

export const placeArticleOrder = createAction('[Shop] Place Article Order', props<{ dto: CreateArticleOrderDto }>());
export const placeArticleOrderSuccess = createAction(
  '[Shop] Place Article Order Success',
  props<{ order: ArticleOrder }>(),
);
export const placeArticleOrderFailure = createAction('[Shop] Place Article Order Failure', props<{ error: string }>());
export const clearPlacedArticleOrder = createAction('[Shop] Clear Placed Article Order');

export const cancelArticleOrder = createAction('[Shop] Cancel Article Order', props<{ id: string }>());
export const cancelArticleOrderSuccess = createAction(
  '[Shop] Cancel Article Order Success',
  props<{ order: ArticleOrder }>(),
);
export const cancelArticleOrderFailure = createAction(
  '[Shop] Cancel Article Order Failure',
  props<{ error: string }>(),
);

/** Statutory withdrawal (until fulfilment started). */
export const withdrawArticleOrder = createAction('[Shop] Withdraw Article Order', props<{ id: string }>());
export const withdrawArticleOrderSuccess = createAction(
  '[Shop] Withdraw Article Order Success',
  props<{ response: ArticleOrderWithdrawResponse }>(),
);
export const withdrawArticleOrderFailure = createAction(
  '[Shop] Withdraw Article Order Failure',
  props<{ error: string }>(),
);

// ---- Delivery addresses ----

export const loadDeliveryAddresses = createAction('[Shop] Load Delivery Addresses');
export const loadDeliveryAddressesSuccess = createAction(
  '[Shop] Load Delivery Addresses Success',
  props<{ response: DeliveryAddressesResponse }>(),
);
export const loadDeliveryAddressesFailure = createAction(
  '[Shop] Load Delivery Addresses Failure',
  props<{ error: string }>(),
);

export type DeliveryAddressMutation =
  | { kind: 'create'; dto: DeliveryAddressInput }
  | { kind: 'update'; id: string; dto: DeliveryAddressInput }
  | { kind: 'setDefault'; id: string }
  | { kind: 'delete'; id: string };

export const mutateDeliveryAddress = createAction(
  '[Shop] Mutate Delivery Address',
  props<{ mutation: DeliveryAddressMutation }>(),
);
export const mutateDeliveryAddressSuccess = createAction(
  '[Shop] Mutate Delivery Address Success',
  props<{ address: DeliveryAddress | null }>(),
);
export const mutateDeliveryAddressFailure = createAction(
  '[Shop] Mutate Delivery Address Failure',
  props<{ error: string }>(),
);
