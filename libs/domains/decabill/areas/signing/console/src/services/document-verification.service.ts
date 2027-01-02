import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { DocumentIdLookupResult, DocumentVerificationResult } from '@decabill/signing-api';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

/** Public verification of issued documents (`/public/documents/verify`): upload a file or look up a Document ID. */
@Injectable()
export class DocumentVerificationService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_URL)}/public/documents/verify`;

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
