import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  AddCartItemDto,
  ApplyCartPromotionCodeDto,
  ApplyCartPromotionCodeResponse,
  Cart,
  CartSummary,
  CheckoutCartDto,
  CheckoutResponse,
  UpdateCartDto,
  UpdateCartItemDto,
} from '../types/cart.types';

/** Persisted cart of the signed-in customer and its checkout. */
@Injectable({
  providedIn: 'root',
})
export class CartService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/cart`;
  }

  getCart(): Observable<Cart> {
    return this.http.get<Cart>(this.baseUrl);
  }

  /** Revision and number of lines only (top bar counter). */
  getSummary(): Observable<CartSummary> {
    return this.http.get<CartSummary>(`${this.baseUrl}/summary`);
  }

  updateCart(dto: UpdateCartDto): Observable<Cart> {
    return this.http.put<Cart>(this.baseUrl, dto);
  }

  /** Removes every line. */
  clearCart(): Observable<Cart> {
    return this.http.delete<Cart>(this.baseUrl);
  }

  addItem(dto: AddCartItemDto): Observable<Cart> {
    return this.http.post<Cart>(`${this.baseUrl}/items`, dto);
  }

  updateItem(id: string, dto: UpdateCartItemDto): Observable<Cart> {
    return this.http.patch<Cart>(`${this.baseUrl}/items/${id}`, dto);
  }

  removeItem(id: string): Observable<Cart> {
    return this.http.delete<Cart>(`${this.baseUrl}/items/${id}`);
  }

  applyPromotionCode(dto: ApplyCartPromotionCodeDto): Observable<ApplyCartPromotionCodeResponse> {
    return this.http.post<ApplyCartPromotionCodeResponse>(`${this.baseUrl}/promotion-code`, dto);
  }

  removePromotionCode(itemId: string): Observable<Cart> {
    return this.http.delete<Cart>(`${this.baseUrl}/items/${itemId}/promotion-code`);
  }

  checkout(dto: CheckoutCartDto): Observable<CheckoutResponse> {
    return this.http.post<CheckoutResponse>(`${this.baseUrl}/checkout`, dto);
  }
}
