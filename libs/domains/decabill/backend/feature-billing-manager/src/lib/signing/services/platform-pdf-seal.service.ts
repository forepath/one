import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { createDetachedCmsSignature } from '../utils/cms-signature.util';
import { appendPdfSignature } from '../utils/pdf-signature.util';

import { SigningKeysService, tenantCertificateName } from './signing-keys.service';

/** Content types that get the embedded platform seal. */
const PDF_MAGIC = Buffer.from('%PDF-', 'latin1');

/**
 * Seals generated PDFs with the tenant's platform key (embedded PAdES-B-B signature, last revision of the file) right
 * before they are archived. Non-PDF content is returned unchanged. Sealing is best effort for existing document
 * pipelines: a failure is logged and the document is archived unsealed (it is still registered and HMAC signed), so
 * a sealing problem never blocks invoicing.
 */
@Injectable()
export class PlatformPdfSealService {
  private readonly logger = new Logger(PlatformPdfSealService.name);

  constructor(private readonly keys: SigningKeysService) {}

  /** Seals a PDF; throws on failure (use for new signature documents where a seal is mandatory). */
  async sealOrThrow(
    content: Buffer,
    options: { tenantId?: string; reason?: string; documentId?: string; signingTime?: Date } = {},
  ): Promise<Buffer> {
    const tenantId = options.tenantId ?? getTenantIdOrDefault();
    const key = await this.keys.getPlatformSealKey(tenantId);
    const ca = await this.keys.getTenantCa(tenantId);
    const name = tenantCertificateName();

    return await appendPdfSignature(
      content,
      {
        fieldName: `Seal-${Date.now()}`,
        name,
        reason:
          options.reason ??
          (options.documentId ? `Document seal (Document ID ${options.documentId})` : 'Document seal'),
        contactInfo: name,
        signingTime: options.signingTime ?? new Date(),
      },
      (signedBytes) => createDetachedCmsSignature(signedBytes, key.material, [ca.material.certificate]),
    );
  }

  /** Seals PDFs, returns other content unchanged; failures are logged and the unsealed content is returned. */
  async seal(content: Buffer, options: { tenantId?: string; documentId?: string } = {}): Promise<Buffer> {
    if (!content.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
      return content;
    }

    try {
      return await this.sealOrThrow(content, options);
    } catch (error) {
      this.logger.error(`Could not seal a document; archiving it unsealed: ${(error as Error).message}`);

      return content;
    }
  }
}
