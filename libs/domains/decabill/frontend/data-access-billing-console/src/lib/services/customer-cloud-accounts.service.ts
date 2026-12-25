import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  CreateCustomerCloudAccountDto,
  CustomerCloudAccount,
  CustomerCloudAccountChoice,
  CustomerCloudAccountListParams,
  CustomerCloudAccountListResponse,
  CustomerCloudAccountOptions,
  CustomerCloudAccountService,
  UpdateCustomerCloudAccountDto,
} from '../types/customer-cloud-accounts.types';

function toParams(values: object): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/**
 * Customer cloud accounts ("bring your own cloud"): the caller's own accounts (`/customer-cloud-accounts`) and, for
 * admins and managers, those of a customer (`/admin/billing/customer-cloud-accounts`: read, verify, deactivate).
 * Credentials are write-only: responses only say which fields are configured.
 */
@Injectable({
  providedIn: 'root',
})
export class CustomerCloudAccountsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  private get base(): string {
    return `${this.apiUrl}/customer-cloud-accounts`;
  }

  private get adminBase(): string {
    return `${this.apiUrl}/admin/billing/customer-cloud-accounts`;
  }

  options(): Observable<CustomerCloudAccountOptions> {
    return this.http.get<CustomerCloudAccountOptions>(`${this.base}/options`);
  }

  list(params: CustomerCloudAccountListParams = {}): Observable<CustomerCloudAccountListResponse> {
    return this.http.get<CustomerCloudAccountListResponse>(this.base, { params: toParams(params) });
  }

  get(id: string): Observable<CustomerCloudAccount> {
    return this.http.get<CustomerCloudAccount>(`${this.base}/${encodeURIComponent(id)}`);
  }

  services(id: string): Observable<CustomerCloudAccountService[]> {
    return this.http.get<CustomerCloudAccountService[]>(`${this.base}/${encodeURIComponent(id)}/services`);
  }

  /** Valid, active accounts the caller can choose when ordering a plan of the service type (names only). */
  choices(serviceTypeId: string, providerId?: string | null): Observable<CustomerCloudAccountChoice[]> {
    return this.http.get<CustomerCloudAccountChoice[]>(`${this.base}/choices`, {
      params: toParams({ serviceTypeId, providerId }),
    });
  }

  create(dto: CreateCustomerCloudAccountDto): Observable<CustomerCloudAccount> {
    return this.http.post<CustomerCloudAccount>(this.base, dto);
  }

  update(id: string, dto: UpdateCustomerCloudAccountDto): Observable<CustomerCloudAccount> {
    return this.http.patch<CustomerCloudAccount>(`${this.base}/${encodeURIComponent(id)}`, dto);
  }

  verify(id: string): Observable<CustomerCloudAccount> {
    return this.http.post<CustomerCloudAccount>(`${this.base}/${encodeURIComponent(id)}/verify`, {});
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${encodeURIComponent(id)}`);
  }

  // --- admin ---------------------------------------------------------------------------------------------------------

  listForCustomer(
    userId: string,
    params: CustomerCloudAccountListParams = {},
  ): Observable<CustomerCloudAccountListResponse> {
    return this.http.get<CustomerCloudAccountListResponse>(this.adminBase, {
      params: toParams({ ...params, userId }),
    });
  }

  /** Accounts an employee may recommend on an offer line (valid + active accounts of the customer). */
  adminChoices(userId: string, serviceTypeId: string): Observable<CustomerCloudAccountChoice[]> {
    return this.http.get<CustomerCloudAccountChoice[]>(`${this.adminBase}/choices`, {
      params: toParams({ userId, serviceTypeId }),
    });
  }

  adminServices(id: string): Observable<CustomerCloudAccountService[]> {
    return this.http.get<CustomerCloudAccountService[]>(`${this.adminBase}/${encodeURIComponent(id)}/services`);
  }

  adminSetActive(id: string, isActive: boolean): Observable<CustomerCloudAccount> {
    return this.http.patch<CustomerCloudAccount>(`${this.adminBase}/${encodeURIComponent(id)}`, { isActive });
  }

  adminVerify(id: string): Observable<CustomerCloudAccount> {
    return this.http.post<CustomerCloudAccount>(`${this.adminBase}/${encodeURIComponent(id)}/verify`, {});
  }
}
