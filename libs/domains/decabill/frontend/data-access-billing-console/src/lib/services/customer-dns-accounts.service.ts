import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  CreateCustomerDnsAccountDto,
  CustomerDnsAccount,
  CustomerDnsAccountDomain,
  CustomerDnsAccountListParams,
  CustomerDnsAccountListResponse,
  CustomerDnsAccountOptions,
  CustomerDnsAccountZone,
  UpdateCustomerDnsAccountDto,
} from '../types/customer-dns-accounts.types';

function toParams(values: object): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    const text = value === null || value === undefined ? '' : String(value).trim();

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/**
 * Own DNS accounts of customers: the caller's accounts (`/customer-dns-accounts`) and, for admins and managers, those
 * of a customer (`/admin/billing/customer-dns-accounts`: read, verify, deactivate). Credentials are write-only.
 */
@Injectable({ providedIn: 'root' })
export class CustomerDnsAccountsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get base(): string {
    return `${this.environment.billing.urls.restApi}/customer-dns-accounts`;
  }

  private get adminBase(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/customer-dns-accounts`;
  }

  options(): Observable<CustomerDnsAccountOptions> {
    return this.http.get<CustomerDnsAccountOptions>(`${this.base}/options`);
  }

  list(params: CustomerDnsAccountListParams = {}): Observable<CustomerDnsAccountListResponse> {
    return this.http.get<CustomerDnsAccountListResponse>(this.base, { params: toParams(params) });
  }

  get(id: string): Observable<CustomerDnsAccount> {
    return this.http.get<CustomerDnsAccount>(`${this.base}/${encodeURIComponent(id)}`);
  }

  domains(id: string): Observable<CustomerDnsAccountDomain[]> {
    return this.http.get<CustomerDnsAccountDomain[]>(`${this.base}/${encodeURIComponent(id)}/domains`);
  }

  /** Zones that exist in the account (asks the provider). */
  zones(id: string): Observable<CustomerDnsAccountZone[]> {
    return this.http.get<CustomerDnsAccountZone[]>(`${this.base}/${encodeURIComponent(id)}/zones`);
  }

  create(dto: CreateCustomerDnsAccountDto): Observable<CustomerDnsAccount> {
    return this.http.post<CustomerDnsAccount>(this.base, dto);
  }

  update(id: string, dto: UpdateCustomerDnsAccountDto): Observable<CustomerDnsAccount> {
    return this.http.patch<CustomerDnsAccount>(`${this.base}/${encodeURIComponent(id)}`, dto);
  }

  verify(id: string): Observable<CustomerDnsAccount> {
    return this.http.post<CustomerDnsAccount>(`${this.base}/${encodeURIComponent(id)}/verify`, {});
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${encodeURIComponent(id)}`);
  }

  // --- admin ---------------------------------------------------------------------------------------------------------

  listForCustomer(
    userId: string,
    params: CustomerDnsAccountListParams = {},
  ): Observable<CustomerDnsAccountListResponse> {
    return this.http.get<CustomerDnsAccountListResponse>(this.adminBase, { params: toParams({ ...params, userId }) });
  }

  adminSetActive(id: string, isActive: boolean): Observable<CustomerDnsAccount> {
    return this.http.patch<CustomerDnsAccount>(`${this.adminBase}/${encodeURIComponent(id)}`, { isActive });
  }

  adminVerify(id: string): Observable<CustomerDnsAccount> {
    return this.http.post<CustomerDnsAccount>(`${this.adminBase}/${encodeURIComponent(id)}/verify`, {});
  }
}
