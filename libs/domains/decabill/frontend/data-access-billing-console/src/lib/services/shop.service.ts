import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { ShippingPreview, ShippingPreviewParams } from '../types/shipping.types';
import type {
  ArticleOrder,
  ArticleOrderPreview,
  AdminArticleOrdersListParams,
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
} from '../types/shop.types';

function toParams(values: Record<string, string | number | undefined | null>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params = params.set(key, String(value).trim());
    }
  }

  return params;
}

/** Customer shop: catalog, article orders and delivery addresses. */
@Injectable({
  providedIn: 'root',
})
export class ShopService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  // ---- Catalog ----

  listArticles(params?: ShopArticlesListParams): Observable<ShopArticlesPage> {
    return this.http.get<ShopArticlesPage>(`${this.apiUrl}/shop/articles`, {
      params: toParams({ limit: params?.limit, offset: params?.offset, search: params?.search }),
    });
  }

  getArticle(id: string): Observable<ShopArticle> {
    return this.http.get<ShopArticle>(`${this.apiUrl}/shop/articles/${id}`);
  }

  /** Picture as blob (served as attachment; the console renders it through an object URL). */
  getArticleImage(articleId: string, imageId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/shop/articles/${articleId}/images/${imageId}`, { responseType: 'blob' });
  }

  getPlanArticles(planId: string): Observable<ShopPlanArticles> {
    return this.http.get<ShopPlanArticles>(`${this.apiUrl}/shop/plan-articles/${planId}`);
  }

  /** Shipping before ordering: an article with the goods in the cart, or a plan (customer currency and address). */
  getShippingPreview(params: ShippingPreviewParams = {}): Observable<ShippingPreview> {
    let query = new HttpParams();

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        query = query.set(key, String(value));
      }
    }

    return this.http.get<ShippingPreview>(`${this.apiUrl}/shop/shipping-preview`, { params: query });
  }

  // ---- Article orders ----

  listArticleOrders(params?: ArticleOrdersListParams): Observable<ArticleOrdersPage> {
    return this.http.get<ArticleOrdersPage>(`${this.apiUrl}/article-orders`, {
      params: toParams({
        limit: params?.limit,
        offset: params?.offset,
        status: params?.status,
        search: params?.search,
      }),
    });
  }

  getArticleOrdersSummary(): Observable<ArticleOrdersSummary> {
    return this.http.get<ArticleOrdersSummary>(`${this.apiUrl}/article-orders/summary`);
  }

  getArticleOrder(id: string): Observable<ArticleOrder> {
    return this.http.get<ArticleOrder>(`${this.apiUrl}/article-orders/${id}`);
  }

  /** Price breakdown of a cart in the caller's billing currency (nothing is stored). */
  previewArticleOrder(dto: Pick<CreateArticleOrderDto, 'lines'>): Observable<ArticleOrderPreview> {
    return this.http.post<ArticleOrderPreview>(`${this.apiUrl}/article-orders/preview`, dto);
  }

  placeArticleOrder(dto: CreateArticleOrderDto): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.apiUrl}/article-orders`, dto);
  }

  cancelArticleOrder(id: string): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.apiUrl}/article-orders/${id}/cancel`, {});
  }

  /** Statutory withdrawal (until fulfilment started): an unpaid invoice is voided, a paid one credited and refunded. */
  withdrawArticleOrder(id: string): Observable<ArticleOrderWithdrawResponse> {
    return this.http.post<ArticleOrderWithdrawResponse>(`${this.apiUrl}/article-orders/${id}/withdraw`, {});
  }

  // ---- Delivery addresses ----

  listDeliveryAddresses(): Observable<DeliveryAddressesResponse> {
    return this.http.get<DeliveryAddressesResponse>(`${this.apiUrl}/customer-profile/delivery-addresses`);
  }

  createDeliveryAddress(dto: DeliveryAddressInput): Observable<DeliveryAddress> {
    return this.http.post<DeliveryAddress>(`${this.apiUrl}/customer-profile/delivery-addresses`, dto);
  }

  updateDeliveryAddress(id: string, dto: DeliveryAddressInput): Observable<DeliveryAddress> {
    return this.http.put<DeliveryAddress>(`${this.apiUrl}/customer-profile/delivery-addresses/${id}`, dto);
  }

  setDefaultDeliveryAddress(id: string): Observable<DeliveryAddress> {
    return this.http.post<DeliveryAddress>(`${this.apiUrl}/customer-profile/delivery-addresses/${id}/default`, {});
  }

  deleteDeliveryAddress(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/customer-profile/delivery-addresses/${id}`);
  }
}

/** Administration of article orders (confirm / decline). */
@Injectable({
  providedIn: 'root',
})
export class AdminArticleOrdersService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/article-orders`;
  }

  list(params?: AdminArticleOrdersListParams): Observable<ArticleOrdersPage> {
    return this.http.get<ArticleOrdersPage>(this.baseUrl, {
      params: toParams({
        limit: params?.limit,
        offset: params?.offset,
        status: params?.status,
        search: params?.search,
        userId: params?.userId,
      }),
    });
  }

  summary(): Observable<ArticleOrdersSummary> {
    return this.http.get<ArticleOrdersSummary>(`${this.baseUrl}/summary`);
  }

  get(id: string): Observable<ArticleOrder> {
    return this.http.get<ArticleOrder>(`${this.baseUrl}/${id}`);
  }

  confirm(id: string, note?: string | null): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.baseUrl}/${id}/confirm`, { note: note ?? null });
  }

  decline(id: string, note?: string | null): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.baseUrl}/${id}/decline`, { note: note ?? null });
  }

  /** Goods left without a shipment (picked up, handed over): the confirmed order becomes shipped. */
  close(id: string, note?: string | null): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.baseUrl}/${id}/close`, { note: note ?? null });
  }

  /** Tries to reserve the stock of a backordered order now; a still short order stays backordered. */
  retry(id: string): Observable<ArticleOrder> {
    return this.http.post<ArticleOrder>(`${this.baseUrl}/${id}/retry`, {});
  }

  /** Statutory withdrawal on behalf of the customer (e.g. received by letter). */
  withdraw(id: string, note?: string | null): Observable<ArticleOrderWithdrawResponse> {
    return this.http.post<ArticleOrderWithdrawResponse>(`${this.baseUrl}/${id}/withdraw`, { note: note ?? null });
  }
}
