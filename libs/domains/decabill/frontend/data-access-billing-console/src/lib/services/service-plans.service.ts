import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  AttachedMeterResponse,
  AttachMeterDto,
  CreateServicePlanDto,
  ScriptOrderField,
  ListParams,
  OrderProvisioningOption,
  PlanAddonOptionDto,
  ServicePlanImage,
  ServicePlanPriceChange,
  ServicePlanPriceVariant,
  ServicePlanResponse,
  UpdateAttachedMeterDto,
  UpdateServicePlanDto,
} from '../types/billing.types';

@Injectable({
  providedIn: 'root',
})
export class ServicePlansService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  /**
   * Get the base URL for the billing API.
   */
  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  /**
   * List all service plans with optional pagination.
   */
  listServicePlans(params?: ListParams): Observable<ServicePlanResponse[]> {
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

    return this.http.get<ServicePlanResponse[]>(`${this.apiUrl}/service-plans`, {
      params: httpParams,
    });
  }

  /** Prices the last daily recalculation stored for a plan (administrators; empty before the first run). */
  listPlanPriceVariants(planId: string): Observable<ServicePlanPriceVariant[]> {
    return this.http.get<ServicePlanPriceVariant[]>(`${this.apiUrl}/service-plan-prices/${planId}`);
  }

  /**
   * Dry run of the daily price recalculation with the current provider prices (administrators): one plan, or every plan
   * with recalculation. Nothing is stored, billed or announced.
   */
  previewPlanPriceChanges(planId?: string | null): Observable<ServicePlanPriceChange[]> {
    return this.http.get<ServicePlanPriceChange[]>(`${this.apiUrl}/service-plan-prices/changes`, {
      params: planId ? { planId } : {},
    });
  }

  /** Catalog pictures of a plan (admin). */
  listPlanImages(planId: string): Observable<ServicePlanImage[]> {
    return this.http.get<ServicePlanImage[]>(`${this.apiUrl}/service-plans/${planId}/images`);
  }

  uploadPlanImage(planId: string, file: File, altText?: string | null): Observable<ServicePlanImage> {
    const body = new FormData();

    body.append('file', file);

    if (altText?.trim()) {
      body.append('altText', altText.trim());
    }

    return this.http.post<ServicePlanImage>(`${this.apiUrl}/service-plans/${planId}/images`, body);
  }

  updatePlanImage(
    planId: string,
    imageId: string,
    patch: { altText?: string | null; position?: number },
  ): Observable<ServicePlanImage[]> {
    return this.http.patch<ServicePlanImage[]>(`${this.apiUrl}/service-plans/${planId}/images/${imageId}`, patch);
  }

  deletePlanImage(planId: string, imageId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/service-plans/${planId}/images/${imageId}`);
  }

  /** Picture content (customers: active plans only), read as blob. */
  planImageContent(planId: string, imageId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/service-plans/${planId}/images/${imageId}/content`, { responseType: 'blob' });
  }

  /**
   * Get a service plan by ID.
   */
  getServicePlan(id: string): Observable<ServicePlanResponse> {
    return this.http.get<ServicePlanResponse>(`${this.apiUrl}/service-plans/${id}`);
  }

  getOrderProvisioningOptions(planId: string): Observable<OrderProvisioningOption[]> {
    return this.http.get<OrderProvisioningOption[]>(
      `${this.apiUrl}/service-plans/${planId}/order-provisioning-options`,
    );
  }

  getOrderAddons(planId: string, provider?: string): Observable<PlanAddonOptionDto[]> {
    const params = provider?.trim() ? { provider: provider.trim() } : undefined;

    return this.http.get<PlanAddonOptionDto[]>(`${this.apiUrl}/service-plans/${planId}/addons`, { params });
  }

  getScriptOrderFields(planId: string, scriptId: string): Observable<ScriptOrderField[]> {
    return this.http.get<ScriptOrderField[]>(`${this.apiUrl}/service-plans/${planId}/scripts/${scriptId}/order-fields`);
  }

  /**
   * Create a new service plan (admin only).
   */
  createServicePlan(servicePlan: CreateServicePlanDto): Observable<ServicePlanResponse> {
    return this.http.post<ServicePlanResponse>(`${this.apiUrl}/service-plans`, servicePlan);
  }

  /**
   * Update an existing service plan (admin only).
   */
  updateServicePlan(id: string, servicePlan: UpdateServicePlanDto): Observable<ServicePlanResponse> {
    return this.http.post<ServicePlanResponse>(`${this.apiUrl}/service-plans/${id}`, servicePlan);
  }

  /**
   * Delete a service plan (admin only).
   */
  deleteServicePlan(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/service-plans/${id}`);
  }

  listPlanMeters(planId: string): Observable<AttachedMeterResponse[]> {
    return this.http.get<AttachedMeterResponse[]>(`${this.apiUrl}/service-plans/${planId}/meters`);
  }

  attachPlanMeter(planId: string, dto: AttachMeterDto): Observable<AttachedMeterResponse> {
    return this.http.post<AttachedMeterResponse>(`${this.apiUrl}/service-plans/${planId}/meters`, dto);
  }

  updatePlanMeter(planId: string, meterId: string, dto: UpdateAttachedMeterDto): Observable<AttachedMeterResponse> {
    return this.http.post<AttachedMeterResponse>(`${this.apiUrl}/service-plans/${planId}/meters/${meterId}`, dto);
  }

  detachPlanMeter(planId: string, meterId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/service-plans/${planId}/meters/${meterId}`);
  }
}
