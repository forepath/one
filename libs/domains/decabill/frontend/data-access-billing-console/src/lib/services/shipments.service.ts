import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { InventoryWithdrawalRequest } from '../types/inventory.types';
import type {
  AddShipmentRequestsDto,
  CreateShipmentDto,
  Shipment,
  ShipmentCarrier,
  ShipmentCarrierCostDto,
  ShipmentCarrierDataDto,
  ShipmentsListParams,
  ShipmentsPage,
  ShipmentsSummary,
} from '../types/shipments.types';

function toParams(values: Record<string, string | number | undefined | null>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params = params.set(key, String(value).trim());
    }
  }

  return params;
}

/** Customer shipments: own shipped and delivered parcels. */
@Injectable({
  providedIn: 'root',
})
export class ShipmentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/shipments`;
  }

  list(params?: ShipmentsListParams): Observable<ShipmentsPage> {
    return this.http.get<ShipmentsPage>(this.baseUrl, {
      params: toParams({ limit: params?.limit, offset: params?.offset }),
    });
  }

  get(id: string): Observable<Shipment> {
    return this.http.get<Shipment>(`${this.baseUrl}/${id}`);
  }

  /** Counts of the caller's shipped and delivered shipments (open is always 0). */
  summary(): Observable<ShipmentsSummary> {
    return this.http.get<ShipmentsSummary>(`${this.baseUrl}/summary`);
  }
}

/** Administration of shipments (contents, carrier and tracking, shipped / delivered). */
@Injectable({
  providedIn: 'root',
})
export class AdminShipmentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/shipments`;
  }

  list(params?: ShipmentsListParams): Observable<ShipmentsPage> {
    return this.http.get<ShipmentsPage>(this.baseUrl, {
      params: toParams({
        limit: params?.limit,
        offset: params?.offset,
        status: params?.status,
        // The API rejects longer searches (400).
        search: params?.search?.trim().slice(0, 200),
        userId: params?.userId,
      }),
    });
  }

  summary(): Observable<ShipmentsSummary> {
    return this.http.get<ShipmentsSummary>(`${this.baseUrl}/summary`);
  }

  get(id: string): Observable<Shipment> {
    return this.http.get<Shipment>(`${this.baseUrl}/${id}`);
  }

  /** Delivery services to choose from, without `other`. */
  listCarriers(): Observable<ShipmentCarrier[]> {
    return this.http.get<ShipmentCarrier[]>(`${this.baseUrl}/carriers`);
  }

  /** Open shipments of the same customer and address the request may join. */
  listForRequest(requestId: string): Observable<Shipment[]> {
    return this.http.get<Shipment[]>(`${this.baseUrl}/for-request/${requestId}`);
  }

  /** Accepted, unshipped requests of the same customer and address. */
  listCandidates(id: string): Observable<InventoryWithdrawalRequest[]> {
    return this.http.get<InventoryWithdrawalRequest[]>(`${this.baseUrl}/${id}/candidates`);
  }

  create(dto: CreateShipmentDto): Observable<Shipment> {
    return this.http.post<Shipment>(this.baseUrl, dto);
  }

  /** Carrier, carrier name, tracking number, tracking URL and note (open shipments only). */
  update(id: string, dto: ShipmentCarrierDataDto): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}`, dto);
  }

  /** What the carrier charged (any status; booked as an expense in cost accounting). */
  setCarrierCost(id: string, dto: ShipmentCarrierCostDto): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}/carrier-cost`, dto);
  }

  addRequests(id: string, dto: AddShipmentRequestsDto): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}/requests`, dto);
  }

  removeRequest(id: string, requestId: string): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}/requests/${requestId}/remove`, {});
  }

  /** Marks the shipment shipped; carrier data given here is applied first. */
  ship(id: string, dto?: ShipmentCarrierDataDto): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}/ship`, dto ?? {});
  }

  deliver(id: string): Observable<Shipment> {
    return this.http.post<Shipment>(`${this.baseUrl}/${id}/deliver`, {});
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
