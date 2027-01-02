import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  CustomerReferenceFile,
  CustomerReferenceItem,
  CustomerReferenceList,
  CustomerReferenceScope,
} from '@decabill/profiles-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import type { Observable } from 'rxjs';

import type {
  CreateCustomerReferenceDto,
  CustomerReferenceListParams,
  UpdateCustomerReferenceDto,
} from '../types/profile-requests.types';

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

  list(scope: CustomerReferenceScope, params: CustomerReferenceListParams = {}): Observable<CustomerReferenceList> {
    return this.http.get<CustomerReferenceList>(this.base(scope), {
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
    version: string,
  ): Observable<CustomerReferenceItem> {
    return this.http.patch<CustomerReferenceItem>(`${this.base(scope)}/${id}`, dto, withVersion(version));
  }

  delete(scope: CustomerReferenceScope, id: string, version: string): Observable<void> {
    return this.http.delete<void>(`${this.base(scope)}/${id}`, withVersion(version));
  }

  uploadDocument(
    scope: CustomerReferenceScope,
    referenceId: string,
    file: File,
    caption?: string | null,
  ): Observable<CustomerReferenceFile> {
    const form = new FormData();

    form.append('file', file, file.name);

    if (caption?.trim()) form.append('caption', caption.trim());

    return this.http.post<CustomerReferenceFile>(`${this.base(scope)}/${referenceId}/documents`, form);
  }

  downloadDocument(scope: CustomerReferenceScope, documentId: string): Observable<Blob> {
    return this.http.get(`${this.base(scope)}/documents/${documentId}/download`, { responseType: 'blob' });
  }

  deleteDocument(scope: CustomerReferenceScope, documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(scope)}/documents/${documentId}`);
  }

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  private base(scope: CustomerReferenceScope): string {
    return scope.kind === 'admin'
      ? `${this.apiUrl}/admin/billing/customer-references`
      : `${this.apiUrl}/customer-references`;
  }
}
