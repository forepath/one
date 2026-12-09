import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { ShippingZone, ShippingZoneInput } from '../types/shipping.types';

/** Shipping zones with their weight brackets (`/admin/billing/shipping-zones`, admins and managers). */
@Injectable({
  providedIn: 'root',
})
export class AdminShippingZonesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  /** All zones, sorted by position and name. */
  list(): Observable<ShippingZone[]> {
    return this.http.get<ShippingZone[]>(`${this.apiUrl}/admin/billing/shipping-zones`);
  }

  get(id: string): Observable<ShippingZone> {
    return this.http.get<ShippingZone>(`${this.apiUrl}/admin/billing/shipping-zones/${id}`);
  }

  create(dto: ShippingZoneInput): Observable<ShippingZone> {
    return this.http.post<ShippingZone>(`${this.apiUrl}/admin/billing/shipping-zones`, dto);
  }

  /** Replaces the whole zone, rates included. */
  update(id: string, dto: ShippingZoneInput): Observable<ShippingZone> {
    return this.http.put<ShippingZone>(`${this.apiUrl}/admin/billing/shipping-zones/${id}`, dto);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/shipping-zones/${id}`);
  }
}
