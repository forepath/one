import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import type {
  AttachMeterDto,
  AttachedMeterResponse,
  CreateServiceTypeDto,
  ListParams,
  OsImage,
  ProviderDetail,
  ProviderLocation,
  ServerType,
  ServiceTypeResponse,
  UpdateAttachedMeterDto,
  UpdateServiceTypeDto,
} from '../types/billing.types';
import { normalizeProviderServerTypes } from '../utils/server-type-list.utils';

@Injectable({
  providedIn: 'root',
})
export class ServiceTypesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  /**
   * Get the base URL for the billing API.
   */
  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  /**
   * Get all registered provider details (id, displayName, configSchema).
   */
  getProviderDetails(): Observable<ProviderDetail[]> {
    return this.http.get<ProviderDetail[]>(`${this.apiUrl}/service-types/providers`);
  }

  /**
   * Get server types with specs and pricing for a provider (e.g. hetzner).
   * Used for server type dropdown and to auto-set plan base price when configSchema.basePriceFromField is set.
   */
  /**
   * With `planId`, every type carries `customerPrice` (that plan's final price on it). `region` limits the types to the
   * region and returns its prices (default: the plan's or provider's default region). `customerCloudAccountId` reads the
   * catalog of the customer's own account instead of the platform's (also for regions and OS images).
   */
  getProviderServerTypes(
    providerId: string,
    serviceTypeId?: string,
    planId?: string,
    region?: string | null,
    customerCloudAccountId?: string | null,
  ): Observable<ServerType[]> {
    let params = new HttpParams();

    if (serviceTypeId?.trim()) {
      params = params.set('serviceTypeId', serviceTypeId);
    }

    if (planId?.trim()) {
      params = params.set('planId', planId);
    }

    if (region?.trim()) {
      params = params.set('region', region.trim());
    }

    if (customerCloudAccountId?.trim()) {
      params = params.set('customerCloudAccountId', customerCloudAccountId.trim());
    }

    return this.http
      .get<unknown>(`${this.apiUrl}/service-types/providers/${encodeURIComponent(providerId)}/server-types`, {
        params,
      })
      .pipe(map((body) => normalizeProviderServerTypes(body)));
  }

  /**
   * Get geography options with human-readable labels for a provider (e.g. hetzner).
   */
  getProviderLocations(
    providerId: string,
    serviceTypeId?: string,
    customerCloudAccountId?: string | null,
  ): Observable<ProviderLocation[]> {
    let params = new HttpParams();

    if (customerCloudAccountId?.trim()) {
      params = params.set('customerCloudAccountId', customerCloudAccountId.trim());
    }

    if (serviceTypeId?.trim()) {
      params = params.set('serviceTypeId', serviceTypeId);
    }

    return this.http.get<ProviderLocation[]>(
      `${this.apiUrl}/service-types/providers/${encodeURIComponent(providerId)}/locations`,
      { params },
    );
  }

  /**
   * Get the operating system images a provider offers (canonical ids; deprecated images are excluded).
   * Providers without OS image support return an empty list.
   */
  getProviderOsImages(
    providerId: string,
    serviceTypeId?: string,
    options: { serverType?: string | null; customerCloudAccountId?: string | null } = {},
  ): Observable<OsImage[]> {
    let params = new HttpParams();

    if (serviceTypeId?.trim()) {
      params = params.set('serviceTypeId', serviceTypeId);
    }

    // Fixed plan server types: the backend keeps only images available for that server type's architecture.
    if (options.serverType?.trim()) {
      params = params.set('serverType', options.serverType.trim());
    }

    if (options.customerCloudAccountId?.trim()) {
      params = params.set('customerCloudAccountId', options.customerCloudAccountId.trim());
    }

    return this.http
      .get<OsImage[] | null>(`${this.apiUrl}/service-types/providers/${encodeURIComponent(providerId)}/os-images`, {
        params,
      })
      .pipe(map((body) => (Array.isArray(body) ? body : [])));
  }

  /**
   * List all service types with optional pagination.
   */
  listServiceTypes(params?: ListParams): Observable<ServiceTypeResponse[]> {
    let httpParams = new HttpParams();

    if (params?.limit !== undefined) {
      httpParams = httpParams.set('limit', params.limit.toString());
    }

    if (params?.offset !== undefined) {
      httpParams = httpParams.set('offset', params.offset.toString());
    }

    if (params?.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }

    return this.http.get<ServiceTypeResponse[]>(`${this.apiUrl}/service-types`, {
      params: httpParams,
    });
  }

  /**
   * Get a service type by ID.
   */
  getServiceType(id: string): Observable<ServiceTypeResponse> {
    return this.http.get<ServiceTypeResponse>(`${this.apiUrl}/service-types/${id}`);
  }

  /**
   * Create a new service type (admin only).
   */
  createServiceType(serviceType: CreateServiceTypeDto): Observable<ServiceTypeResponse> {
    return this.http.post<ServiceTypeResponse>(`${this.apiUrl}/service-types`, serviceType);
  }

  /**
   * Update an existing service type (admin only).
   */
  updateServiceType(id: string, serviceType: UpdateServiceTypeDto): Observable<ServiceTypeResponse> {
    return this.http.post<ServiceTypeResponse>(`${this.apiUrl}/service-types/${id}`, serviceType);
  }

  /**
   * Delete a service type (admin only).
   */
  deleteServiceType(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/service-types/${id}`);
  }

  listServiceTypeMeters(serviceTypeId: string): Observable<AttachedMeterResponse[]> {
    return this.http.get<AttachedMeterResponse[]>(`${this.apiUrl}/service-types/${serviceTypeId}/meters`);
  }

  attachServiceTypeMeter(serviceTypeId: string, dto: AttachMeterDto): Observable<AttachedMeterResponse> {
    return this.http.post<AttachedMeterResponse>(`${this.apiUrl}/service-types/${serviceTypeId}/meters`, dto);
  }

  updateServiceTypeMeter(
    serviceTypeId: string,
    meterId: string,
    dto: UpdateAttachedMeterDto,
  ): Observable<AttachedMeterResponse> {
    return this.http.post<AttachedMeterResponse>(
      `${this.apiUrl}/service-types/${serviceTypeId}/meters/${meterId}`,
      dto,
    );
  }

  detachServiceTypeMeter(serviceTypeId: string, meterId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/service-types/${serviceTypeId}/meters/${meterId}`);
  }
}
