import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  CreateDocumentTemplateDto,
  DocumentAuthoringListParams,
  DocumentLanguage,
  DocumentTemplateResponse,
  DocumentTemplateVersionResponse,
  PaginatedDocumentTemplatesResponse,
  UpdateDocumentTemplateDto,
} from '@decabill/documents-api';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import { documentAuthoringListParams } from '../utils/document-authoring-params.utils';

/** Multi-language document templates (`/admin/billing/document-templates`). */
@Injectable({
  providedIn: 'root',
})
export class AdminDocumentTemplatesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/document-templates`;
  }

  list(params?: DocumentAuthoringListParams): Observable<PaginatedDocumentTemplatesResponse> {
    return this.http.get<PaginatedDocumentTemplatesResponse>(this.baseUrl, {
      params: documentAuthoringListParams(params),
    });
  }

  get(id: string): Observable<DocumentTemplateResponse> {
    return this.http.get<DocumentTemplateResponse>(`${this.baseUrl}/${id}`);
  }

  create(dto: CreateDocumentTemplateDto): Observable<DocumentTemplateResponse> {
    return this.http.post<DocumentTemplateResponse>(this.baseUrl, dto);
  }

  /** Saves the draft (name, description, definition). */
  update(id: string, dto: UpdateDocumentTemplateDto, version: string): Observable<DocumentTemplateResponse> {
    return this.http.put<DocumentTemplateResponse>(`${this.baseUrl}/${id}`, dto, withVersion(version));
  }

  /** Publishes the draft: specimen PDF + definition JSON archived per language (admins only; managers get 403). */
  publish(id: string): Observable<DocumentTemplateVersionResponse> {
    return this.http.post<DocumentTemplateVersionResponse>(`${this.baseUrl}/${id}/publish`, {});
  }

  archive(id: string): Observable<DocumentTemplateResponse> {
    return this.http.post<DocumentTemplateResponse>(`${this.baseUrl}/${id}/archive`, {});
  }

  unarchive(id: string): Observable<DocumentTemplateResponse> {
    return this.http.post<DocumentTemplateResponse>(`${this.baseUrl}/${id}/unarchive`, {});
  }

  /** Specimen PDF of the saved draft in one language (not archived). */
  preview(id: string, language: DocumentLanguage): Observable<Blob> {
    return this.http.post(`${this.baseUrl}/${id}/preview`, { language }, { responseType: 'blob' });
  }

  listVersions(id: string): Observable<DocumentTemplateVersionResponse[]> {
    return this.http.get<DocumentTemplateVersionResponse[]>(`${this.baseUrl}/${id}/versions`);
  }

  getVersion(id: string, versionId: string): Observable<DocumentTemplateVersionResponse> {
    return this.http.get<DocumentTemplateVersionResponse>(`${this.baseUrl}/${id}/versions/${versionId}`);
  }

  /** Archived (sealed) specimen PDF of a published version in one language. */
  downloadSpecimen(id: string, versionId: string, language: DocumentLanguage): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/versions/${versionId}/specimen`, {
      params: { language },
      responseType: 'blob',
    });
  }
}
