import { type SignerSubject, type SignerType, SigningKeyKind, SigningKeyOwnerType } from '@decabill/signing-api';
import { ISSUER, type IssuerApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type * as x509 from '@peculiar/x509';

import {
  FALLBACK_CERTIFICATE_NAME,
  SIGNING_KEY_ALGORITHM_ID,
  SIGNING_KEY_RENEWAL_MARGIN_DAYS,
  TENANT_CA_VALIDITY_DAYS,
} from '../constants/signing.constants';
import { SIGNING_SETTINGS } from '../constants/signing.settings';
import type { SigningKeyEntity } from '../entities/signing-key.entity';
import { SigningKeysRepository } from '../repositories/signing-keys.repository';
import type {
  LoadedSigningKey,
  SigningKeyMaterial,
  SigningKeyOwner,
  SigningKeysFilter,
} from '../types/signing-key.types';
import {
  createLeafCertificate,
  createRootCertificate,
  exportSigningKey,
  importSigningKey,
} from '../utils/signing-crypto.utils';

const DAY_MS = 86_400_000;
const tenantCa = (tenantId: string): SigningKeyOwner => ({
  tenantId,
  kind: SigningKeyKind.TENANT_CA,
  ownerType: SigningKeyOwnerType.TENANT,
  ownerId: null,
});
const platformSeal = (tenantId: string): SigningKeyOwner => ({
  ...tenantCa(tenantId),
  kind: SigningKeyKind.PLATFORM_SEAL,
});

/**
 * The document signing PKI of a tenant: a root certificate created on first use, a platform seal key issued by it
 * (rotated after `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` or on demand) and one key per signing party (renewed after
 * `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS` on the next use). Rotation retires the previous key: retired keys keep
 * verifying the documents they signed. Concurrent creation is settled by the unique active-key index.
 *
 * Private keys only leave this service as loaded `CryptoKey`s for signing; nothing returns them to clients.
 */
@Injectable()
export class SigningKeysService {
  private readonly logger = new Logger(SigningKeysService.name);

  constructor(
    private readonly repository: SigningKeysRepository,
    @Inject(ISSUER) private readonly issuer: IssuerApi,
    @Inject(SIGNING_SETTINGS.token) private readonly settings: SettingsOf<typeof SIGNING_SETTINGS>,
  ) {}

  /** Name of the tenant in its root and seal certificates. */
  getTenantCertificateName(): string {
    return this.issuer.findIssuerName() ?? FALLBACK_CERTIFICATE_NAME;
  }

  /** Active root certificate of the tenant (created on first use). */
  async getTenantCa(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    const owner = tenantCa(tenantId);
    const existing = await this.repository.findActive(owner);

    if (existing && !this.expiresSoon(existing, now)) {
      return await this.load(existing);
    }

    const organization = this.getTenantCertificateName();

    return await this.create(owner, existing, () =>
      createRootCertificate(
        { commonName: `${organization} Document Signing CA`, organization },
        TENANT_CA_VALIDITY_DAYS,
        now,
      ),
    );
  }

  /** Active platform seal key of the tenant; rotated when older than the rotation interval or about to expire. */
  async getPlatformSealKey(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    const existing = await this.repository.findActive(platformSeal(tenantId));

    return existing && !this.needsRenewal(existing, now, this.settings.platformKeyRotationDays)
      ? await this.load(existing)
      : await this.issuePlatformSealKey(tenantId, existing, now);
  }

  /** Retires the active platform seal key and issues a new one (admin action). */
  async rotatePlatformSealKey(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    return await this.issuePlatformSealKey(tenantId, await this.repository.findActive(platformSeal(tenantId)), now);
  }

  /**
   * Personal key of a signing party (account or external signer identity): the same key is used for every signature
   * of that party until it expires; then the next signature renews it.
   */
  async getSignerKey(
    tenantId: string,
    ownerType: SignerType,
    ownerId: string,
    subject: SignerSubject,
    now = new Date(),
  ): Promise<LoadedSigningKey> {
    const validityDays = this.settings.signerKeyValidityDays;
    const owner = { tenantId, kind: SigningKeyKind.SIGNER, ownerType, ownerId };
    const existing = await this.repository.findActive(owner);

    return existing && !this.needsRenewal(existing, now, validityDays)
      ? await this.load(existing)
      : await this.issueLeaf(owner, subject, validityDays, existing, now);
  }

  /** A key of the tenant by id, also a retired one. `null` without its private part. */
  async findUsableKey(tenantId: string, id: string): Promise<LoadedSigningKey | null> {
    const row = await this.repository.findById(tenantId, id);

    return row?.privateKey ? await this.load(row) : null;
  }

  /** Public data of the keys of the tenant. */
  async listKeys(
    tenantId: string,
    filter: SigningKeysFilter,
    limit: number,
    offset: number,
  ): Promise<{ items: SigningKeyEntity[]; total: number }> {
    return await this.repository.list(tenantId, filter, limit, offset);
  }

  /** Root certificates (active and retired) that documents of the tenant chain to. */
  async listTrustedRoots(tenantId: string): Promise<x509.X509Certificate[]> {
    const roots: x509.X509Certificate[] = [];

    for (const row of await this.repository.listTenantCas(tenantId)) {
      roots.push(
        (await importSigningKey({ publicKeySpki: row.publicKey, certificatePem: row.certificatePem })).certificate,
      );
    }

    return roots;
  }

  /** All root certificates in one PEM file, newest first. Creates the first one. */
  async exportRootCertificates(tenantId: string): Promise<string> {
    await this.getTenantCa(tenantId);

    const roots = await this.repository.listTenantCas(tenantId);

    return `${roots.map((row) => row.certificatePem.trim()).join('\n')}\n`;
  }

  async findByFingerprint(tenantId: string, fingerprint: string): Promise<SigningKeyEntity | null> {
    return await this.repository.findByFingerprint(tenantId, fingerprint);
  }

  private expiresSoon(row: SigningKeyEntity, now: Date): boolean {
    return row.notAfter.getTime() - now.getTime() <= SIGNING_KEY_RENEWAL_MARGIN_DAYS * DAY_MS;
  }

  private needsRenewal(row: SigningKeyEntity, now: Date, maxAgeDays: number): boolean {
    return this.expiresSoon(row, now) || now.getTime() - row.createdAt.getTime() >= maxAgeDays * DAY_MS;
  }

  private async issuePlatformSealKey(
    tenantId: string,
    previous: SigningKeyEntity | null,
    now: Date,
  ): Promise<LoadedSigningKey> {
    const organization = this.getTenantCertificateName();

    return await this.issueLeaf(
      platformSeal(tenantId),
      { commonName: `${organization} Document Seal`, organization },
      this.settings.platformKeyRotationDays + SIGNING_KEY_RENEWAL_MARGIN_DAYS,
      previous,
      now,
    );
  }

  private async issueLeaf(
    owner: SigningKeyOwner,
    subject: SignerSubject,
    validityDays: number,
    previous: SigningKeyEntity | null,
    now: Date,
  ): Promise<LoadedSigningKey> {
    const ca = await this.getTenantCa(owner.tenantId, now);

    return await this.create(owner, previous, () => createLeafCertificate(subject, ca.material, validityDays, now));
  }

  private async create(
    owner: SigningKeyOwner,
    previous: SigningKeyEntity | null,
    generate: () => Promise<SigningKeyMaterial>,
  ): Promise<LoadedSigningKey> {
    const material = await generate();
    const exported = await exportSigningKey(material);

    if (previous) {
      await this.repository.retire(previous.id);
    }

    try {
      const entity = await this.repository.create({
        ...owner,
        algorithm: SIGNING_KEY_ALGORITHM_ID,
        publicKey: exported.publicKeySpki,
        privateKey: exported.privateKeyPkcs8,
        certificatePem: exported.certificatePem,
        certificateSerial: exported.serialNumber,
        fingerprint: exported.fingerprint,
        subjectName: material.certificate.subjectName.getField('CN')[0] ?? '',
        notBefore: exported.notBefore,
        notAfter: exported.notAfter,
      });

      this.logger.log(`Issued ${owner.kind} key ${entity.fingerprint} (tenant ${owner.tenantId})`);

      return { entity, material };
    } catch (error) {
      // Another process created the active key at the same time: use that one.
      const concurrent = await this.repository.findActive(owner);

      if (concurrent) {
        return await this.load(concurrent);
      }

      throw error;
    }
  }

  private async load(row: SigningKeyEntity): Promise<LoadedSigningKey> {
    return {
      entity: row,
      material: await importSigningKey({
        privateKeyPkcs8: row.privateKey,
        publicKeySpki: row.publicKey,
        certificatePem: row.certificatePem,
      }),
    };
  }
}
