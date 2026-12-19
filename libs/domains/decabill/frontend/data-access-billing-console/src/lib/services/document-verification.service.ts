import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { DocumentIdLookupResult, DocumentVerificationResult } from '../types/document-signing.types';

/** Public verification of issued documents (`/public/documents/verify`): upload a file or look up a Document ID. */
@Injectable({
  providedIn: 'root',
})
export class DocumentVerificationService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/public/documents/verify`;
  }

  /** Verifies an uploaded file (multipart `document`; the file is hashed and parsed, never stored). */
  verifyFile(file: File): Observable<DocumentVerificationResult> {
    const body = new FormData();

    body.append('document', file, file.name);

    return this.http.post<DocumentVerificationResult>(this.baseUrl, body);
  }

  /** Looks up a printed Document ID (existence and registration time only). */
  lookupDocumentId(documentId: string): Observable<DocumentIdLookupResult> {
    return this.http.get<DocumentIdLookupResult>(`${this.baseUrl}/document-id`, {
      params: new HttpParams().set('documentId', documentId.trim()),
    });
  }
}
