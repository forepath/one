import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';

import { ADMIN_FILE_MANAGER_MAX_VERIFY_BYTES } from '../../constants/admin-file-manager.constants';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { computeStoredFileContentHashes, shortShaFromLong } from '../../utils/stored-file-hash.util';
import type {
  DocumentIdLookupResponseDto,
  DocumentVerificationResponseDto,
  DocumentVerificationVerdict,
} from '../dto/document-verification.dto';

import { PdfSignatureVerificationService } from './pdf-signature-verification.service';

/**
 * Public verification of documents issued by the tenant (`/verify` page): an uploaded file is matched against the
 * signed file registry (hashes + registry signature) and its embedded PDF signatures are checked against the tenant's
 * root certificates. Uploads are never stored. Lookups by Document ID only confirm existence and date.
 */
@Injectable()
export class DocumentVerificationService {
  constructor(
    private readonly registry: StoredFileRegistryService,
    private readonly pdfVerification: PdfSignatureVerificationService,
  ) {}

  async verifyUpload(content: Buffer | undefined, size?: number): Promise<DocumentVerificationResponseDto> {
    if (!content?.length) {
      throw new BadRequestException('Document file is required');
    }

    if ((size ?? content.byteLength) > ADMIN_FILE_MANAGER_MAX_VERIFY_BYTES) {
      throw new PayloadTooLargeException('Document exceeds maximum size');
    }

    const tenantId = getTenantIdOrDefault();
    const hashes = computeStoredFileContentHashes(content);
    const candidates = (await this.registry.findByContentSha256(hashes.sha256)).filter(
      (row) => row.tenantId === tenantId,
    );
    const registered = candidates.find((row) => this.registry.verifyFromBuffer(row, content)) ?? null;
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
      contentSha256: hashes.sha256,
      ...(registered
        ? {
            documentId: shortShaFromLong(this.registry.toShas(registered).long),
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

  async lookupDocumentId(documentId: string | undefined): Promise<DocumentIdLookupResponseDto> {
    const tenantId = getTenantIdOrDefault();
    const rows = documentId
      ? (await this.registry.findByDocumentId(documentId)).filter((row) => row.tenantId === tenantId)
      : [];
    // Short ids may collide: only an unambiguous match is reported.
    const row = rows.length === 1 ? rows[0] : null;

    if (!row?.contentSha256) {
      return { found: false };
    }

    return {
      found: true,
      documentId: shortShaFromLong(this.registry.toShas(row).long),
      registeredAt: row.createdAt.toISOString(),
      signed: Boolean(row.signature),
    };
  }
}
