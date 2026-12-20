import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  CreateDocumentBuildingBlockDto,
  DocumentAuthoringListParams,
  DocumentBuildingBlockResponse,
  DocumentBuildingBlockVersionResponse,
  PaginatedDocumentBuildingBlocksResponse,
  UpdateDocumentBuildingBlockDto,
} from '../types/documents.types';

/** List query of the document authoring lists (templates, building blocks). */
export function documentAuthoringListParams(params?: DocumentAuthoringListParams): HttpParams {
  let httpParams = new HttpParams();

  if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

  if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

  if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

  if (params?.includeArchived) httpParams = httpParams.set('includeArchived', 'true');

  return httpParams;
}

/** Reusable text building blocks of documents and templates (`/admin/billing/document-building-blocks`). */
@Injectable({
  providedIn: 'root',
})
export class AdminDocumentBuildingBlocksService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/document-building-blocks`;
  }

  list(params?: DocumentAuthoringListParams): Observable<PaginatedDocumentBuildingBlocksResponse> {
    return this.http.get<PaginatedDocumentBuildingBlocksResponse>(this.baseUrl, {
      params: documentAuthoringListParams(params),
    });
  }

  get(id: string): Observable<DocumentBuildingBlockResponse> {
    return this.http.get<DocumentBuildingBlockResponse>(`${this.baseUrl}/${id}`);
  }

  create(dto: CreateDocumentBuildingBlockDto): Observable<DocumentBuildingBlockResponse> {
    return this.http.post<DocumentBuildingBlockResponse>(this.baseUrl, dto);
  }

  /** Saves the draft (name, category, locked, content). */
  update(id: string, dto: UpdateDocumentBuildingBlockDto): Observable<DocumentBuildingBlockResponse> {
    return this.http.put<DocumentBuildingBlockResponse>(`${this.baseUrl}/${id}`, dto);
  }

  /** Publishes the draft as the next immutable version (admins only; managers get 403). */
  publish(id: string): Observable<DocumentBuildingBlockVersionResponse> {
    return this.http.post<DocumentBuildingBlockVersionResponse>(`${this.baseUrl}/${id}/publish`, {});
  }

  archive(id: string): Observable<DocumentBuildingBlockResponse> {
    return this.http.post<DocumentBuildingBlockResponse>(`${this.baseUrl}/${id}/archive`, {});
  }

  unarchive(id: string): Observable<DocumentBuildingBlockResponse> {
    return this.http.post<DocumentBuildingBlockResponse>(`${this.baseUrl}/${id}/unarchive`, {});
  }

  listVersions(id: string): Observable<DocumentBuildingBlockVersionResponse[]> {
    return this.http.get<DocumentBuildingBlockVersionResponse[]>(`${this.baseUrl}/${id}/versions`);
  }

  getVersion(id: string, versionId: string): Observable<DocumentBuildingBlockVersionResponse> {
    return this.http.get<DocumentBuildingBlockVersionResponse>(`${this.baseUrl}/${id}/versions/${versionId}`);
  }
}
