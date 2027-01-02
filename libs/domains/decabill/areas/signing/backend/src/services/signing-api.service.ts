import type {
  SealOptions,
  SignerKeyRecord,
  SignerSubject,
  SignerType,
  SigningApi,
  SignPdfInput,
} from '@decabill/signing-api';
import { Injectable } from '@nestjs/common';

import { PlatformPdfSealService } from './platform-pdf-seal.service';
import { SignerSignaturesService } from './signer-signatures.service';
import { SigningKeysService } from './signing-keys.service';

/** What other areas may do with the keys of a tenant. */
@Injectable()
export class SigningApiService implements SigningApi<Buffer> {
  constructor(
    private readonly keys: SigningKeysService,
    private readonly seals: PlatformPdfSealService,
    private readonly signatures: SignerSignaturesService,
  ) {}

  async seal(content: Buffer, options?: Pick<SealOptions, 'tenantId' | 'documentId'>): Promise<Buffer> {
    return await this.seals.seal(content, options);
  }

  async sealOrThrow(content: Buffer, options?: SealOptions): Promise<Buffer> {
    return await this.seals.sealOrThrow(content, options);
  }

  async getSignerKey(
    tenantId: string,
    type: SignerType,
    ownerId: string,
    subject: SignerSubject,
  ): Promise<SignerKeyRecord> {
    const { id, certificateSerial, fingerprint } = (await this.keys.getSignerKey(tenantId, type, ownerId, subject))
      .entity;

    return { id, certificateSerial, fingerprint };
  }

  async signDetached(tenantId: string, keyId: string, data: Uint8Array): Promise<string> {
    return await this.signatures.signDetached(tenantId, keyId, data);
  }

  async signPdf(pdf: Buffer, input: SignPdfInput): Promise<Buffer> {
    return await this.signatures.signPdf(pdf, input);
  }

  getTenantCertificateName(): string {
    return this.keys.getTenantCertificateName();
  }
}
