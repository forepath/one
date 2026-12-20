import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  DocumentSigningCodeResponse,
  DocumentSigningConfirmation,
  DocumentSigningResult,
  DocumentSigningSession,
  DocumentSigningTarget,
  PaperSignaturePayload,
  SignDocumentDto,
} from '../types/document-signing.types';

/** PNG data URL (or bare base64) as a Blob for multipart uploads. */
export function pngDataUrlToBlob(dataUrl: string): Blob {
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: 'image/png' });
}

/** Multipart body of a paper signature (`scan`, `signature`, `initials?` files plus text parts). */
export function paperSignatureFormData(payload: PaperSignaturePayload): FormData {
  const body = new FormData();

  body.append('scan', payload.scan, payload.scan.name);
  body.append('signature', pngDataUrlToBlob(payload.signatureImage), 'signature.png');

  if (payload.initialsImage) {
    body.append('initials', pngDataUrlToBlob(payload.initialsImage), 'initials.png');
  }

  if (payload.confirmationToken) {
    body.append('confirmationToken', payload.confirmationToken);
  }

  if (payload.fields && Object.keys(payload.fields).length > 0) {
    body.append('fields', JSON.stringify(payload.fields));
  }

  if (payload.location?.trim()) {
    body.append('location', payload.location.trim());
  }

  body.append('timeZone', payload.timeZone);

  if (payload.consent !== undefined) {
    body.append('consent', String(payload.consent));
  }

  return body;
}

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
