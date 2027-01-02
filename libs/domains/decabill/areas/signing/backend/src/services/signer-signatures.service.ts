import type { SignPdfInput } from '@decabill/signing-api';
import { Injectable, NotFoundException } from '@nestjs/common';
import type * as x509 from '@peculiar/x509';

import type { SigningKeyMaterial } from '../types/signing-key.types';
import { createDetachedCmsSignature } from '../utils/cms-signature.utils';
import { appendPdfSignature } from '../utils/pdf-signature-writer.utils';
import { isIssuedBy, signDetachedRaw } from '../utils/signing-crypto.utils';

import { SigningKeysService } from './signing-keys.service';

/** Signs with the keys of people, on their behalf. */
@Injectable()
export class SignerSignaturesService {
  constructor(private readonly keys: SigningKeysService) {}

  async signDetached(tenantId: string, keyId: string, data: Uint8Array): Promise<string> {
    const key = await this.keys.findUsableKey(tenantId, keyId);

    if (!key) {
      throw new NotFoundException('Signing key not found');
    }

    return await signDetachedRaw(key.material.privateKey, data);
  }

  async signPdf(pdf: Buffer, input: SignPdfInput): Promise<Buffer> {
    const material = await this.getMaterial(input);
    const chain = await this.listIssuers(input.tenantId, material.certificate);

    return await appendPdfSignature(pdf, input.signature, (bytes) =>
      createDetachedCmsSignature(bytes, material, chain),
    );
  }

  private async getMaterial({ tenantId, keyId, fallback }: SignPdfInput): Promise<SigningKeyMaterial> {
    const key = await this.keys.findUsableKey(tenantId, keyId);

    if (key) return key.material;

    if (!fallback.ownerId) {
      throw new Error('Signer key owner of a party is unknown');
    }

    return (await this.keys.getSignerKey(tenantId, fallback.type, fallback.ownerId, fallback.subject)).material;
  }

  /** The root certificate that issued this one. Empty when the tenant does not have it any more. */
  private async listIssuers(tenantId: string, certificate: x509.X509Certificate): Promise<x509.X509Certificate[]> {
    for (const root of await this.keys.listTrustedRoots(tenantId)) {
      if (await isIssuedBy(certificate, root)) return [root];
    }

    return [];
  }
}
