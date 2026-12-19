import { createHash } from 'node:crypto';

import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import type { SigningKeyKind } from '../constants/signing.constants';
import { verifyDetachedCmsSignature } from '../utils/cms-signature.util';
import { extractPdfSignatures } from '../utils/pdf-signature.util';

import { SigningKeysService } from './signing-keys.service';

/** Verification of one embedded signature. */
export interface VerifiedPdfSignature {
  /** Intact and chains to the tenant root. */
  valid: boolean;
  /** Covers the whole file (true for the last signature of an unmodified file). */
  coversWholeFile: boolean;
  signerName?: string;
  reason?: string;
  location?: string;
  signingTime?: Date;
  /** `sha256:<hex>` of the signer certificate. */
  certificateFingerprint?: string;
  /** Kind of the tenant key that signed (platform seal, signer), when it is one of the tenant's keys. */
  keyKind?: SigningKeyKind;
  error?: string;
}

/** Result of verifying a PDF's embedded signatures. */
export interface PdfVerificationResult {
  /** `valid`: all signatures valid and the last one covers the whole file; `modified`: changed after signing. */
  verdict: 'valid' | 'invalid' | 'modified' | 'unsigned';
  signatures: VerifiedPdfSignature[];
}

/** Verifies embedded PDF signatures against the tenant's root certificates (active and retired). */
@Injectable()
export class PdfSignatureVerificationService {
  constructor(private readonly keys: SigningKeysService) {}

  async verify(pdf: Buffer, tenantId = getTenantIdOrDefault()): Promise<PdfVerificationResult> {
    const extracted = extractPdfSignatures(pdf);

    if (!extracted.length) {
      return { verdict: 'unsigned', signatures: [] };
    }

    const roots = await this.keys.trustedRoots(tenantId);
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
