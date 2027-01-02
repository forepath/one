import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { ListSigningKeysParams, PaginatedSigningKeysResponse, SigningKeyResponse } from '@decabill/signing-api';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

/** Document signing keys of the tenant (`/admin/billing/signing-keys`, admins only). */
@Injectable()
export class SigningKeysService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_URL)}/admin/billing/signing-keys`;

  /** Keys (public data only), optionally filtered by kind / owner type and a search term. */
  list(params: ListSigningKeysParams = {}): Observable<PaginatedSigningKeysResponse> {
    let query = new HttpParams();

    if (params.kind) query = query.set('kind', params.kind);

    if (params.ownerType) query = query.set('ownerType', params.ownerType);

    if (params.search?.trim()) query = query.set('search', params.search.trim());

    if (params.limit !== undefined) query = query.set('limit', String(params.limit));

    if (params.offset !== undefined) query = query.set('offset', String(params.offset));

    return this.http.get<PaginatedSigningKeysResponse>(this.baseUrl, { params: query });
  }

  /** Retires the platform seal key and issues a new one (documents sealed before keep verifying). */
  rotatePlatformKey(): Observable<SigningKeyResponse> {
    return this.http.post<SigningKeyResponse>(`${this.baseUrl}/platform/rotate`, {});
  }

  /** Root certificates of the tenant's signing CA as PEM bundle. */
  downloadRootCertificates(): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/root-certificates`, { responseType: 'blob' });
  }
}
