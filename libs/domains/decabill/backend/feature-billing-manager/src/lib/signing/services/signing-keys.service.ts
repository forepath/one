import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type * as x509 from '@peculiar/x509';

import {
  DEFAULT_PLATFORM_KEY_ROTATION_DAYS,
  DEFAULT_SIGNER_KEY_VALIDITY_DAYS,
  PLATFORM_KEY_ROTATION_DAYS_SETTING,
  SIGNER_KEY_VALIDITY_DAYS_SETTING,
  SIGNING_KEY_RENEWAL_MARGIN_DAYS,
  SigningKeyKind,
  SigningKeyOwnerType,
  TENANT_CA_VALIDITY_DAYS,
} from '../constants/signing.constants';
import type { SigningKeyEntity } from '../entities/signing-key.entity';
import { SigningKeysRepository } from '../repositories/signing-keys.repository';
import {
  createLeafCertificate,
  createRootCertificate,
  exportSigningKey,
  importSigningKey,
  SIGNING_KEY_ALGORITHM_ID,
  type CertificateSubject,
  type SigningKeyMaterial,
} from '../utils/signing-crypto.util';

const DAY_MS = 86_400_000;

/** A usable key: its row and the loaded key material. */
export interface LoadedSigningKey {
  entity: SigningKeyEntity;
  material: SigningKeyMaterial;
}

function positiveIntegerSetting(key: string, fallback: number): number {
  const value = Number(process.env[key]);

  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Name of the tenant used in its CA and seal certificates (issuer name, else a neutral fallback). */
export function tenantCertificateName(): string {
  return process.env['BILLING_ISSUER_NAME']?.trim() || 'Decabill';
}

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

  constructor(private readonly repository: SigningKeysRepository) {}

  /** Active root certificate of the tenant (created on first use). */
  async getTenantCa(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    const existing = await this.repository.findActive(
      tenantId,
      SigningKeyKind.TENANT_CA,
      SigningKeyOwnerType.TENANT,
      null,
    );

    if (existing && existing.notAfter.getTime() - now.getTime() > SIGNING_KEY_RENEWAL_MARGIN_DAYS * DAY_MS) {
      return await this.load(existing);
    }

    return await this.create(tenantId, SigningKeyKind.TENANT_CA, SigningKeyOwnerType.TENANT, null, existing, async () =>
      createRootCertificate(
        { commonName: `${tenantCertificateName()} Document Signing CA`, organization: tenantCertificateName() },
        TENANT_CA_VALIDITY_DAYS,
        now,
      ),
    );
  }

  /** Active platform seal key of the tenant; rotated when older than the rotation interval or about to expire. */
  async getPlatformSealKey(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    const existing = await this.repository.findActive(
      tenantId,
      SigningKeyKind.PLATFORM_SEAL,
      SigningKeyOwnerType.TENANT,
      null,
    );

    if (
      existing &&
      !this.needsRenewal(
        existing,
        now,
        positiveIntegerSetting(PLATFORM_KEY_ROTATION_DAYS_SETTING, DEFAULT_PLATFORM_KEY_ROTATION_DAYS),
      )
    ) {
      return await this.load(existing);
    }

    return await this.issueLeaf(
      tenantId,
      SigningKeyKind.PLATFORM_SEAL,
      SigningKeyOwnerType.TENANT,
      null,
      { commonName: `${tenantCertificateName()} Document Seal`, organization: tenantCertificateName() },
      positiveIntegerSetting(PLATFORM_KEY_ROTATION_DAYS_SETTING, DEFAULT_PLATFORM_KEY_ROTATION_DAYS) +
        SIGNING_KEY_RENEWAL_MARGIN_DAYS,
      existing,
      now,
    );
  }

  /** Retires the active platform seal key and issues a new one (admin action). */
  async rotatePlatformSealKey(tenantId: string, now = new Date()): Promise<LoadedSigningKey> {
    const existing = await this.repository.findActive(
      tenantId,
      SigningKeyKind.PLATFORM_SEAL,
      SigningKeyOwnerType.TENANT,
      null,
    );

    return await this.issueLeaf(
      tenantId,
      SigningKeyKind.PLATFORM_SEAL,
      SigningKeyOwnerType.TENANT,
      null,
      { commonName: `${tenantCertificateName()} Document Seal`, organization: tenantCertificateName() },
      positiveIntegerSetting(PLATFORM_KEY_ROTATION_DAYS_SETTING, DEFAULT_PLATFORM_KEY_ROTATION_DAYS) +
        SIGNING_KEY_RENEWAL_MARGIN_DAYS,
      existing,
      now,
    );
  }

  /**
   * Personal key of a signing party (account or external signer identity): the same key is used for every signature
   * of that party until it expires; then the next signature renews it.
   */
  async getSignerKey(
    tenantId: string,
    ownerType: SigningKeyOwnerType.USER | SigningKeyOwnerType.EXTERNAL_SIGNER,
    ownerId: string,
    subject: CertificateSubject,
    now = new Date(),
  ): Promise<LoadedSigningKey> {
    const validityDays = positiveIntegerSetting(SIGNER_KEY_VALIDITY_DAYS_SETTING, DEFAULT_SIGNER_KEY_VALIDITY_DAYS);
    const existing = await this.repository.findActive(tenantId, SigningKeyKind.SIGNER, ownerType, ownerId);

    if (existing && !this.needsRenewal(existing, now, validityDays)) {
      return await this.load(existing);
    }

    return await this.issueLeaf(
      tenantId,
      SigningKeyKind.SIGNER,
      ownerType,
      ownerId,
      subject,
      validityDays,
      existing,
      now,
    );
  }

  /** Root certificates (active and retired) that documents of the tenant chain to. */
  async trustedRoots(tenantId: string): Promise<x509.X509Certificate[]> {
    const rows = await this.repository.findTenantCas(tenantId);
    const roots: x509.X509Certificate[] = [];

    for (const row of rows) {
      roots.push(
        (await importSigningKey({ publicKeySpki: row.publicKey, certificatePem: row.certificatePem })).certificate,
      );
    }

    return roots;
  }

  /** Public data of a key (certificate and metadata) by id. */
  async getPublic(tenantId: string, id: string): Promise<SigningKeyEntity> {
    const row = await this.repository.findById(tenantId, id);

    if (!row) {
      throw new NotFoundException('Signing key not found');
    }

    return row;
  }

  async findByFingerprint(tenantId: string, fingerprint: string): Promise<SigningKeyEntity | null> {
    return await this.repository.findByFingerprint(tenantId, fingerprint);
  }

  private needsRenewal(row: SigningKeyEntity, now: Date, maxAgeDays: number): boolean {
    const expiresSoon = row.notAfter.getTime() - now.getTime() <= SIGNING_KEY_RENEWAL_MARGIN_DAYS * DAY_MS;
    const tooOld = now.getTime() - row.createdAt.getTime() >= maxAgeDays * DAY_MS;

    return expiresSoon || tooOld;
  }

  private async issueLeaf(
    tenantId: string,
    kind: SigningKeyKind,
    ownerType: SigningKeyOwnerType,
    ownerId: string | null,
    subject: CertificateSubject,
    validityDays: number,
    previous: SigningKeyEntity | null,
    now: Date,
  ): Promise<LoadedSigningKey> {
    const ca = await this.getTenantCa(tenantId, now);

    return await this.create(tenantId, kind, ownerType, ownerId, previous, async () =>
      createLeafCertificate(subject, ca.material, validityDays, now),
    );
  }

  private async create(
    tenantId: string,
    kind: SigningKeyKind,
    ownerType: SigningKeyOwnerType,
    ownerId: string | null,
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
        tenantId,
        kind,
        ownerType,
        ownerId,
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

      this.logger.log(`Issued ${kind} key ${entity.fingerprint} (tenant ${tenantId})`);

      return { entity, material };
    } catch (error) {
      // Another process created the active key at the same time: use that one.
      const concurrent = await this.repository.findActive(tenantId, kind, ownerType, ownerId);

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
