import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { SubscriptionResponse } from '../types/billing.types';
import type {
  CreateCustomerReferenceDto,
  CustomerReferencesInput,
  CustomerReferenceItem,
  CustomerReferenceListParams,
  CustomerReferenceListResponse,
  ReferenceDocument,
  UpdateCustomerReferenceDto,
} from '../types/customer-references.types';

/**
 * Whose references: the caller's own (`/customer-references`) or, for admins and managers, those of a customer
 * (`/admin/billing/customer-references`, `userId` required for lists and new entries).
 */
export type CustomerReferenceScope = { kind: 'customer' } | { kind: 'admin'; userId: string };

function toParams(values: object): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/** Reference registry ("your reference") and reference documents (signed purchase orders). */
@Injectable({
  providedIn: 'root',
})
export class CustomerReferencesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  private base(scope: CustomerReferenceScope): string {
    return scope.kind === 'admin'
      ? `${this.apiUrl}/admin/billing/customer-references`
      : `${this.apiUrl}/customer-references`;
  }

  list(
    scope: CustomerReferenceScope,
    params: CustomerReferenceListParams = {},
  ): Observable<CustomerReferenceListResponse> {
    return this.http.get<CustomerReferenceListResponse>(this.base(scope), {
      params: toParams({ ...params, ...(scope.kind === 'admin' ? { userId: scope.userId } : {}) }),
    });
  }

  get(scope: CustomerReferenceScope, id: string): Observable<CustomerReferenceItem> {
    return this.http.get<CustomerReferenceItem>(`${this.base(scope)}/${id}`);
  }

  create(scope: CustomerReferenceScope, dto: CreateCustomerReferenceDto): Observable<CustomerReferenceItem> {
    return this.http.post<CustomerReferenceItem>(
      this.base(scope),
      scope.kind === 'admin' ? { ...dto, userId: scope.userId } : dto,
    );
  }

  update(
    scope: CustomerReferenceScope,
    id: string,
    dto: UpdateCustomerReferenceDto,
  ): Observable<CustomerReferenceItem> {
    return this.http.patch<CustomerReferenceItem>(`${this.base(scope)}/${id}`, dto);
  }

  delete(scope: CustomerReferenceScope, id: string): Observable<void> {
    return this.http.delete<void>(`${this.base(scope)}/${id}`);
  }

  uploadDocument(
    scope: CustomerReferenceScope,
    referenceId: string,
    file: File,
    caption?: string | null,
  ): Observable<ReferenceDocument> {
    const form = new FormData();

    form.append('file', file, file.name);

    if (caption?.trim()) form.append('caption', caption.trim());

    return this.http.post<ReferenceDocument>(`${this.base(scope)}/${referenceId}/documents`, form);
  }

  downloadDocument(scope: CustomerReferenceScope, documentId: string): Observable<Blob> {
    return this.http.get(`${this.base(scope)}/documents/${documentId}/download`, { responseType: 'blob' });
  }

  deleteDocument(scope: CustomerReferenceScope, documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(scope)}/documents/${documentId}`);
  }

  /** References of a subscription's future invoices (the caller's own, or any of the tenant for admins). */
  updateSubscriptionReferences(
    scope: CustomerReferenceScope,
    subscriptionId: string,
    customerReferences: CustomerReferencesInput,
  ): Observable<SubscriptionResponse> {
    const url =
      scope.kind === 'admin'
        ? `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/references`
        : `${this.apiUrl}/subscriptions/${subscriptionId}/references`;

    return this.http.put<SubscriptionResponse>(url, { customerReferences });
  }
}
