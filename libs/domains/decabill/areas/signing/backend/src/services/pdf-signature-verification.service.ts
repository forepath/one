import { createHash } from 'node:crypto';

import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';

import type { PdfVerificationResult, VerifiedPdfSignature } from '../types/pdf-signature.types';
import { verifyDetachedCmsSignature } from '../utils/cms-signature.utils';
import { extractPdfSignatures } from '../utils/pdf-signature-reader.utils';

import { SigningKeysService } from './signing-keys.service';

/** Verifies embedded PDF signatures against the tenant's root certificates (active and retired). */
@Injectable()
export class PdfSignatureVerificationService {
  constructor(private readonly keys: SigningKeysService) {}

  async verify(pdf: Buffer, tenantId = getTenantIdOrDefault()): Promise<PdfVerificationResult> {
    const extracted = extractPdfSignatures(pdf);

    if (!extracted.length) {
      return { verdict: 'unsigned', signatures: [] };
    }

    const roots = await this.keys.listTrustedRoots(tenantId);
    const signatures: VerifiedPdfSignature[] = [];

    for (const signature of extracted) {
      const result = await verifyDetachedCmsSignature(
        signature.cms,
        signature.signedBytes,
        roots,
        signature.signingTime,
      );
      const fingerprint = result.signerCertificateDer
        ? `sha256:${createHash('sha256').update(result.signerCertificateDer).digest('hex')}`
        : undefined;
      const key = fingerprint ? await this.keys.findByFingerprint(tenantId, fingerprint) : null;

      signatures.push({
        // Only the tenant's own keys (platform seal, signer keys) count: a certificate that merely chains to the
        // tenant root but is unknown to the key registry is rejected.
        valid: result.valid && !!key,
        coversWholeFile: signature.coversWholeFile,
        signerName: signature.name,
        reason: signature.reason,
        location: signature.location,
        signingTime: signature.signingTime,
        certificateFingerprint: fingerprint,
        keyKind: key?.kind,
        error: result.error,
      });
    }

    const allValid = signatures.every((signature) => signature.valid);
    const lastCoversFile = signatures[signatures.length - 1].coversWholeFile;

    return {
      verdict: !allValid ? 'invalid' : lastCoversFile ? 'valid' : 'modified',
      signatures,
    };
  }
}
