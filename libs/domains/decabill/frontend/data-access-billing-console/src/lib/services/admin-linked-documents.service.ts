import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  DocumentLinkTargetType,
  LinkedDocumentListParams,
  PaginatedLinkedDocuments,
} from '../types/documents-customer.types';

/** Documents linked to one object (`GET /admin/billing/documents?linkType=&targetId=`), for the Documents sections. */
@Injectable({
  providedIn: 'root',
})
export class AdminLinkedDocumentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  list(
    linkType: DocumentLinkTargetType,
    targetId: string,
    params: LinkedDocumentListParams = {},
  ): Observable<PaginatedLinkedDocuments> {
    let query = new HttpParams().set('linkType', linkType).set('targetId', targetId);

    if (params.limit !== undefined) query = query.set('limit', String(params.limit));

    if (params.offset !== undefined) query = query.set('offset', String(params.offset));

    if (params.search?.trim()) query = query.set('search', params.search.trim());

    return this.http.get<PaginatedLinkedDocuments>(`${this.environment.billing.urls.restApi}/admin/billing/documents`, {
      params: query,
    });
  }
}
