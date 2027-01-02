import { FILE_VERIFY_MAX_BYTES, FILES_API, type FilesApi } from '@decabill/files-api';
import type {
  DocumentIdLookupResult,
  DocumentVerificationResult,
  DocumentVerificationVerdict,
} from '@decabill/signing-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';

import { PdfSignatureVerificationService } from './pdf-signature-verification.service';

/**
 * Public verification of documents issued by the tenant (`/verify` page): an uploaded file is matched against the
 * signed file registry (hashes + registry signature) and its embedded PDF signatures are checked against the tenant's
 * root certificates. Uploads are never stored. Lookups by Document ID only confirm existence and date.
 */
@Injectable()
export class DocumentVerificationService {
  constructor(
    @Inject(FILES_API) private readonly files: FilesApi,
    private readonly pdfVerification: PdfSignatureVerificationService,
  ) {}

  async verifyUpload(content: Buffer | undefined, size?: number): Promise<DocumentVerificationResult> {
    if (!content?.length) {
      throw new BadRequestException('Document file is required');
    }

    if ((size ?? content.byteLength) > FILE_VERIFY_MAX_BYTES) {
      throw new PayloadTooLargeException('Document exceeds maximum size');
    }

    const tenantId = getTenantIdOrDefault();
    const { contentSha256, file: registered } = await this.files.checkAuthenticity(tenantId, content);
    // Always checked (no file-type shortcut the uploader controls): content without signatures is simply unsigned.
    const embedded = await this.pdfVerification.verify(content, tenantId);
    let verdict: DocumentVerificationVerdict;

    if (embedded.verdict === 'invalid') {
      verdict = 'invalid';
    } else if (embedded.verdict === 'modified') {
      verdict = 'modified';
    } else if (registered || embedded.verdict === 'valid') {
      verdict = 'authentic';
    } else {
      verdict = 'unknown';
    }

    return {
      verdict,
      contentSha256,
      ...(registered
        ? {
            documentId: registered.shas.short,
            registeredAt: registered.createdAt.toISOString(),
          }
        : {}),
      signatures: embedded.signatures.map((signature) => ({
        valid: signature.valid,
        ...(signature.keyKind ? { kind: signature.keyKind } : {}),
        ...(signature.signerName ? { signerName: signature.signerName } : {}),
        ...(signature.signingTime ? { signingTime: signature.signingTime.toISOString() } : {}),
        ...(signature.reason ? { reason: signature.reason } : {}),
        ...(signature.location ? { location: signature.location } : {}),
      })),
    };
  }

  async lookupDocumentId(documentId: string | undefined): Promise<DocumentIdLookupResult> {
    const tenantId = getTenantIdOrDefault();
    const rows = documentId ? await this.files.listByDocumentId(tenantId, documentId) : [];
    // Short ids may collide: only an unambiguous match is reported.
    const row = rows.length === 1 ? rows[0] : null;

    if (!row?.contentSha256) {
      return { found: false };
    }

    return {
      found: true,
      documentId: row.shas.short,
      registeredAt: row.createdAt.toISOString(),
      signed: row.signed,
    };
  }
}
