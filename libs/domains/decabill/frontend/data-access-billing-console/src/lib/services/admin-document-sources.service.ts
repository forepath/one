import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { DocumentSourceUploadResult } from '../types/documents.types';

/** Uploaded source PDFs of documents and templates (`/admin/billing/document-sources`). */
@Injectable({
  providedIn: 'root',
})
export class AdminDocumentSourcesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/document-sources`;
  }

  /** Uploads a PDF (multipart `document`; PDF only, at most 15 MiB). */
  upload(file: File): Observable<DocumentSourceUploadResult> {
    const body = new FormData();

    body.append('document', file, file.name);

    return this.http.post<DocumentSourceUploadResult>(this.baseUrl, body);
  }

  /** The uploaded PDF (for the editor's page viewer). */
  download(storedFileId: string): Observable<ArrayBuffer> {
    return this.http.get(`${this.baseUrl}/${storedFileId}`, { responseType: 'arraybuffer' });
  }
}
