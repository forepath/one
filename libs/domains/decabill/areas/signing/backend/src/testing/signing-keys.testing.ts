import { SigningKeyKind } from '@decabill/signing-api';
import { PDFDocument } from 'pdf-lib';

import { SIGNING_SETTINGS } from '../constants/signing.settings';
import type { SigningKeyEntity } from '../entities/signing-key.entity';
import type { SigningKeysRepository } from '../repositories/signing-keys.repository';
import { SigningKeysService } from '../services/signing-keys.service';
import type { SigningKeyOwner } from '../types/signing-key.types';

export const TEST_ISSUER = 'Acme GmbH';

type KeysRepository = Pick<
  SigningKeysRepository,
  'findActive' | 'findById' | 'findByFingerprint' | 'listTenantCas' | 'create' | 'retire'
> & { rows: SigningKeyEntity[] };

/** Keeps keys in memory. Like in the database, an owner has only one active key. */
export function createKeysRepository(): KeysRepository {
  const rows: SigningKeyEntity[] = [];
  const findActive = async (owner: SigningKeyOwner): Promise<SigningKeyEntity | null> =>
    rows.find(
      (row) =>
        row.tenantId === owner.tenantId &&
        row.kind === owner.kind &&
        row.ownerType === owner.ownerType &&
        (row.ownerId ?? null) === owner.ownerId &&
        !row.retiredAt,
    ) ?? null;

  return {
    rows,
    findActive,
    findById: async (tenantId: string, id: string) =>
      rows.find((row) => row.tenantId === tenantId && row.id === id) ?? null,
    findByFingerprint: async (tenantId: string, fingerprint: string) =>
      rows.find((row) => row.tenantId === tenantId && row.fingerprint === fingerprint) ?? null,
    listTenantCas: async (tenantId: string) =>
      rows.filter((row) => row.tenantId === tenantId && row.kind === SigningKeyKind.TENANT_CA).reverse(),
    create: async (row: Omit<SigningKeyEntity, 'id' | 'createdAt' | 'retiredAt'>) => {
      if (await findActive({ ...row, ownerId: row.ownerId ?? null })) {
        throw new Error('duplicate key value violates unique constraint');
      }

      const entity: SigningKeyEntity = { ...row, id: `k${rows.length + 1}`, createdAt: new Date(), retiredAt: null };

      rows.push(entity);

      return entity;
    },
    retire: async (id: string) => {
      for (const row of rows) if (row.id === id) row.retiredAt = new Date();
    },
  };
}

/** Real keys and certificates, in memory. */
export function createSigningKeys({ issuerName = TEST_ISSUER }: { issuerName?: string | null } = {}): {
  keys: SigningKeysService;
  repository: KeysRepository;
} {
  const repository = createKeysRepository();
  const keys = new SigningKeysService(
    repository as never,
    { findIssuerName: () => issuerName },
    SIGNING_SETTINGS.values,
  );

  return { keys, repository };
}

export async function createPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();

  document.addPage();

  return Buffer.from(await document.save());
}
