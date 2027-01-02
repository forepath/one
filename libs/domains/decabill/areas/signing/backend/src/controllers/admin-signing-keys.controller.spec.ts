import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException } from '@nestjs/common';

import { AdminSigningKeysController } from './admin-signing-keys.controller';

describe('AdminSigningKeysController', () => {
  const keys = {
    listKeys: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    rotatePlatformSealKey: jest.fn(),
    exportRootCertificates: jest.fn().mockResolvedValue('A\nB\n'),
  };
  const controller = new AdminSigningKeysController(keys as never);
  const row = {
    id: 'k1',
    kind: 'platform_seal',
    ownerType: 'tenant',
    algorithm: 'ecdsa-p256',
    subjectName: 'Acme Document Seal',
    fingerprint: 'sha256:ab',
    certificateSerial: '01',
    notBefore: new Date('2026-01-01T00:00:00Z'),
    notAfter: new Date('2027-01-01T00:00:00Z'),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    privateKey: 'secret',
  };

  beforeEach(() => keys.listKeys.mockClear());

  it('passes a trimmed, length-capped search and the filters on', async () => {
    await runWithTenantId('t1', () =>
      controller.list('signer', undefined, undefined, '500', '10', `  ${'x'.repeat(250)}  `),
    );

    expect(keys.listKeys).toHaveBeenCalledWith('t1', { kind: 'signer', search: 'x'.repeat(200) }, 200, 10);
  });

  it('omits an empty search', async () => {
    await runWithTenantId('t1', () => controller.list(undefined, undefined, undefined, undefined, undefined, '   '));

    expect(keys.listKeys).toHaveBeenCalledWith('t1', {}, 50, 0);
  });

  it('rejects unknown filters', async () => {
    await expect(controller.list('nope')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, 'nobody')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, undefined, 'not-a-uuid')).rejects.toThrow(BadRequestException);
  });

  it('returns only public data of a key', async () => {
    keys.listKeys.mockResolvedValueOnce({ items: [{ ...row, retiredAt: row.notAfter }], total: 1 });

    const { items } = await controller.list();

    expect(items[0]).toMatchObject({ id: 'k1', ownerId: null, retiredAt: '2027-01-01T00:00:00.000Z' });
    expect(items[0]).not.toHaveProperty('privateKey');
  });

  it('replaces the seal key of the tenant', async () => {
    keys.rotatePlatformSealKey.mockResolvedValue({ entity: row });

    await expect(runWithTenantId('t1', () => controller.rotatePlatformKey())).resolves.toMatchObject({
      id: 'k1',
      retiredAt: null,
    });
    expect(keys.rotatePlatformSealKey).toHaveBeenCalledWith('t1');
  });

  it('sends all root certificates', async () => {
    const file = await runWithTenantId('t1', () => controller.rootCertificates());

    expect(keys.exportRootCertificates).toHaveBeenCalledWith('t1');
    expect(file.getStream().read().toString()).toBe('A\nB\n');
    expect(file.getHeaders()).toMatchObject({
      type: 'application/x-pem-file',
      disposition: 'attachment; filename="document-signing-root-certificates.pem"',
    });
  });
});
