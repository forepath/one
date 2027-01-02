import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  DocumentSigningCodeResponse,
  DocumentSigningConfirmation,
  DocumentSigningResult,
  DocumentSigningSession,
  DocumentSigningTarget,
  SignDocumentDto,
} from '@decabill/documents-api';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { PaperSignaturePayload } from '../types/paper-signature.types';
import { paperSignatureFormData } from '../utils/paper-signature.utils';

/**
 * Signing API of one signer: customers (`/documents/:id/signing`), employees (`/admin/billing/documents/:id/signing`)
 * and external signers (`/public/documents/sign/:token`) share the same flow (session, content, confirm, sign,
 * decline, paper).
 */
@Injectable({
  providedIn: 'root',
})
export class DocumentSigningService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  /** Base URL of the target's signing endpoints. */
  baseUrl(target: DocumentSigningTarget): string {
    switch (target.kind) {
      case 'customer':
        return `${this.apiUrl}/documents/${encodeURIComponent(target.documentId)}/signing`;
      case 'employee':
        return `${this.apiUrl}/admin/billing/documents/${encodeURIComponent(target.documentId)}/signing`;
      case 'public':
        return `${this.apiUrl}/public/documents/sign/${encodeURIComponent(target.token)}`;
    }
  }

  getSession(target: DocumentSigningTarget): Observable<DocumentSigningSession> {
    return this.http.get<DocumentSigningSession>(this.baseUrl(target));
  }

  /** The content PDF (sealed, as sent). */
  getContent(target: DocumentSigningTarget): Observable<ArrayBuffer> {
    return this.http.get(`${this.baseUrl(target)}/content`, { responseType: 'arraybuffer' });
  }

  requestCode(target: DocumentSigningTarget): Observable<DocumentSigningCodeResponse> {
    return this.http.post<DocumentSigningCodeResponse>(`${this.baseUrl(target)}/request-code`, {});
  }

  /** Accounts: `POST …/confirm`; external signers: `POST …/verify-code` with the emailed code. */
  confirm(target: DocumentSigningTarget, dto: ConfirmDocumentSigningDto): Observable<DocumentSigningConfirmation> {
    if (target.kind === 'public') {
      return this.http.post<DocumentSigningConfirmation>(`${this.baseUrl(target)}/verify-code`, {
        code: dto.code ?? '',
      });
    }

    return this.http.post<DocumentSigningConfirmation>(`${this.baseUrl(target)}/confirm`, dto);
  }

  sign(target: DocumentSigningTarget, dto: SignDocumentDto): Observable<DocumentSigningResult> {
    return this.http.post<DocumentSigningResult>(`${this.baseUrl(target)}/sign`, dto);
  }

  decline(target: DocumentSigningTarget, dto: DeclineDocumentDto): Observable<DocumentSigningResult> {
    return this.http.post<DocumentSigningResult>(`${this.baseUrl(target)}/decline`, dto);
  }

  paper(target: DocumentSigningTarget, payload: PaperSignaturePayload): Observable<DocumentSigningResult> {
    return this.http.post<DocumentSigningResult>(`${this.baseUrl(target)}/paper`, paperSignatureFormData(payload));
  }

  /** Employees upload a paper signature on behalf of any signer of the document (recorded as employee upload). */
  paperForParty(
    documentId: string,
    partyId: string,
    payload: PaperSignaturePayload,
  ): Observable<DocumentSigningResult> {
    return this.http.post<DocumentSigningResult>(
      `${this.apiUrl}/admin/billing/documents/${encodeURIComponent(documentId)}/parties/${encodeURIComponent(partyId)}/paper`,
      paperSignatureFormData({ ...payload, confirmationToken: null }),
    );
  }
}
