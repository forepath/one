import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  CustomerDocumentDetail,
  CustomerDocumentListParams,
  PaginatedCustomerDocuments,
} from '../types/documents-customer.types';

/** Documents of the signed-in customer (`/documents`): signer, copy recipient or shared with the customer. */
@Injectable({
  providedIn: 'root',
})
export class DocumentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/documents`;
  }

  list(params: CustomerDocumentListParams = {}): Observable<PaginatedCustomerDocuments> {
    let query = new HttpParams();

    if (params.limit !== undefined) query = query.set('limit', String(params.limit));

    if (params.offset !== undefined) query = query.set('offset', String(params.offset));

    if (params.status) query = query.set('status', params.status);

    if (params.search?.trim()) query = query.set('search', params.search.trim());

    return this.http.get<PaginatedCustomerDocuments>(this.baseUrl, { params: query });
  }

  get(id: string): Observable<CustomerDocumentDetail> {
    return this.http.get<CustomerDocumentDetail>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }

  /** The content PDF as sent (before signatures). */
  downloadContent(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${encodeURIComponent(id)}/content`, { responseType: 'blob' });
  }

  /** The signed final PDF (completed documents). */
  downloadFinal(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${encodeURIComponent(id)}/final`, { responseType: 'blob' });
  }
}
