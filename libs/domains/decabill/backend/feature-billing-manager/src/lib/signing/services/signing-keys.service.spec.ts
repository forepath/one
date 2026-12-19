import { PDFDocument } from 'pdf-lib';

import { SigningKeyKind, SigningKeyOwnerType } from '../constants/signing.constants';
import type { SigningKeyEntity } from '../entities/signing-key.entity';

import { PdfSignatureVerificationService } from './pdf-signature-verification.service';
import { PlatformPdfSealService } from './platform-pdf-seal.service';
import { SigningKeysService } from './signing-keys.service';

/** The value, failing the test when it is missing (instead of a non-null assertion). */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value');

  return value;
}

/** In-memory stand-in for SigningKeysRepository (unique active key per owner like the partial index). */
function memoryRepository() {
  const rows: SigningKeyEntity[] = [];
  const active = (tenantId: string, kind: string, ownerType: string, ownerId: string | null) =>
    rows.find(
      (row) =>
        row.tenantId === tenantId &&
        row.kind === kind &&
        row.ownerType === ownerType &&
        (row.ownerId ?? null) === ownerId &&
        !row.retiredAt,
    ) ?? null;

  return {
    rows,
    findActive: jest.fn(async (t: string, k: string, o: string, id: string | null) => active(t, k, o, id)),
    findById: jest.fn(async (t: string, id: string) => rows.find((r) => r.tenantId === t && r.id === id) ?? null),
    findByFingerprint: jest.fn(
      async (t: string, f: string) => rows.find((r) => r.tenantId === t && r.fingerprint === f) ?? null,
    ),
    findTenantCas: jest.fn(async (t: string) =>
      rows.filter((r) => r.tenantId === t && r.kind === SigningKeyKind.TENANT_CA),
    ),
    create: jest.fn(async (row: Omit<SigningKeyEntity, 'id' | 'createdAt' | 'retiredAt'>) => {
      if (active(row.tenantId, row.kind, row.ownerType, row.ownerId ?? null)) {
        throw new Error('duplicate key value violates unique constraint');
      }

      const entity = { ...row, id: `k${rows.length + 1}`, createdAt: new Date(), retiredAt: null } as SigningKeyEntity;

      rows.push(entity);

      return entity;
    }),
    retire: jest.fn(async (id: string) => {
      const row = rows.find((r) => r.id === id);

      if (row) row.retiredAt = new Date();
    }),
  };
}

async function samplePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();

  document.addPage();

  return Buffer.from(await document.save());
}

describe('SigningKeysService', () => {
  jest.setTimeout(30_000);

  it('creates the tenant CA once and issues seal and signer keys from it', async () => {
    const repository = memoryRepository();
    const service = new SigningKeysService(repository as never);
    const seal = await service.getPlatformSealKey('t1');
    const again = await service.getPlatformSealKey('t1');
    const signer = await service.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', {
      commonName: 'Jane Doe',
      email: 'jane@example.com',
    });

    expect(again.entity.id).toBe(seal.entity.id);
    expect(repository.rows.filter((r) => r.kind === SigningKeyKind.TENANT_CA)).toHaveLength(1);
    expect(signer.entity).toEqual(
      expect.objectContaining({ kind: SigningKeyKind.SIGNER, ownerId: 'u1', subjectName: 'Jane Doe' }),
    );
    expect(signer.material.certificate.issuer).toBe(seal.material.certificate.issuer);
  });

  it('rotates the platform key and keeps old seals verifiable', async () => {
    const repository = memoryRepository();
    const keys = new SigningKeysService(repository as never);
    const sealer = new PlatformPdfSealService(keys);
    const verifier = new PdfSignatureVerificationService(keys);
    const before = await sealer.sealOrThrow(await samplePdf(), { tenantId: 't1', documentId: 'abc1234' });
    const first = await keys.getPlatformSealKey('t1');
    const rotated = await keys.rotatePlatformSealKey('t1');

    expect(rotated.entity.id).not.toBe(first.entity.id);
    expect(repository.rows.find((r) => r.id === first.entity.id)?.retiredAt).toBeInstanceOf(Date);

    const result = await verifier.verify(before, 't1');

    expect(result.verdict).toBe('valid');
    expect(result.signatures[0]).toEqual(
      expect.objectContaining({ valid: true, keyKind: SigningKeyKind.PLATFORM_SEAL }),
    );
  });

  it('renews the platform key after the rotation interval', async () => {
    const repository = memoryRepository();
    const service = new SigningKeysService(repository as never);
    const first = await service.getPlatformSealKey('t1', new Date('2026-01-01T00:00:00Z'));

    required(repository.rows.find((r) => r.id === first.entity.id)).createdAt = new Date('2025-01-01T00:00:00Z');

    const later = await service.getPlatformSealKey('t1', new Date('2026-01-02T00:00:00Z'));

    expect(later.entity.id).not.toBe(first.entity.id);
  });

  it('reports unsigned, foreign-tenant and modified documents', async () => {
    const repository = memoryRepository();
    const keys = new SigningKeysService(repository as never);
    const sealer = new PlatformPdfSealService(keys);
    const verifier = new PdfSignatureVerificationService(keys);
    const unsigned = await samplePdf();
    const sealed = await sealer.sealOrThrow(unsigned, { tenantId: 't1' });

    await expect(verifier.verify(unsigned, 't1')).resolves.toEqual({ verdict: 'unsigned', signatures: [] });
    expect((await verifier.verify(sealed, 't2')).verdict).toBe('invalid');
    expect((await verifier.verify(Buffer.concat([sealed, Buffer.from('\n% appended\n')]), 't1')).verdict).toBe(
      'modified',
    );
  });

  it('returns non-PDF content unchanged and never throws from seal()', async () => {
    const keys = { getPlatformSealKey: jest.fn().mockRejectedValue(new Error('boom')) };
    const sealer = new PlatformPdfSealService(keys as never);
    const csv = Buffer.from('a;b\n1;2\n');
    const pdf = await samplePdf();

    expect(await sealer.seal(csv)).toBe(csv);
    expect(await sealer.seal(pdf, { tenantId: 't1' })).toBe(pdf);
  });
});
