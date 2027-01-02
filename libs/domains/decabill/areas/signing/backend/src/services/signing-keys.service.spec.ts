import { SigningKeyKind, SigningKeyOwnerType } from '@decabill/signing-api';
import { Logger } from '@nestjs/common';

import { createSigningKeys } from '../testing/signing-keys.testing';

describe('SigningKeysService', () => {
  const subject = { commonName: 'Jane Doe', email: 'jane@example.com' };

  beforeAll(() => void jest.spyOn(Logger.prototype, 'log').mockImplementation());
  afterAll(() => jest.restoreAllMocks());

  it('creates the tenant CA once and issues seal and signer keys from it', async () => {
    const { keys, repository } = createSigningKeys();
    const seal = await keys.getPlatformSealKey('t1');
    const again = await keys.getPlatformSealKey('t1');
    const signer = await keys.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', subject);

    expect(again.entity.id).toBe(seal.entity.id);
    expect(repository.rows.filter((row) => row.kind === SigningKeyKind.TENANT_CA)).toHaveLength(1);
    expect(signer.entity).toMatchObject({ kind: SigningKeyKind.SIGNER, ownerId: 'u1', subjectName: 'Jane Doe' });
    expect(signer.material.certificate.issuer).toBe(seal.material.certificate.issuer);
    expect(seal.entity.subjectName).toBe('Acme GmbH Document Seal');
  });

  it('names a tenant without a company name neutrally', () => {
    expect(createSigningKeys().keys.getTenantCertificateName()).toBe('Acme GmbH');
    expect(createSigningKeys({ issuerName: null }).keys.getTenantCertificateName()).toBe('Decabill');
  });

  it('uses one key per person until it is too old', async () => {
    const { keys } = createSigningKeys();
    const key = await keys.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', subject);
    const other = await keys.getSignerKey('t1', SigningKeyOwnerType.EXTERNAL_SIGNER, 'u1', subject);

    expect(other.entity.id).not.toBe(key.entity.id);
    expect((await keys.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', subject)).entity.id).toBe(key.entity.id);

    key.entity.createdAt = new Date(Date.now() - 731 * 86_400_000);

    expect((await keys.getSignerKey('t1', SigningKeyOwnerType.USER, 'u1', subject)).entity.id).not.toBe(key.entity.id);
  });

  it('renews the platform key after the rotation interval', async () => {
    const { keys } = createSigningKeys();
    const first = await keys.getPlatformSealKey('t1', new Date('2026-01-01T00:00:00Z'));

    first.entity.createdAt = new Date('2025-01-01T00:00:00Z');

    const later = await keys.getPlatformSealKey('t1', new Date('2026-01-02T00:00:00Z'));

    expect(later.entity.id).not.toBe(first.entity.id);
  });

  it('retires the replaced key, which stays usable by its id', async () => {
    const { keys, repository } = createSigningKeys();
    const first = await keys.getPlatformSealKey('t1');
    const rotated = await keys.rotatePlatformSealKey('t1');

    expect(rotated.entity.id).not.toBe(first.entity.id);
    expect(repository.rows.find(({ id }) => id === first.entity.id)?.retiredAt).toBeInstanceOf(Date);
    await expect(keys.findUsableKey('t1', first.entity.id)).resolves.toMatchObject({ entity: first.entity });
    await expect(keys.findUsableKey('t2', first.entity.id)).resolves.toBeNull();
    await expect(keys.findByFingerprint('t1', first.entity.fingerprint)).resolves.toBe(first.entity);
  });

  it('does not use a key without its private part', async () => {
    const { keys } = createSigningKeys();
    const { entity } = await keys.getPlatformSealKey('t1');

    entity.privateKey = '';

    await expect(keys.findUsableKey('t1', entity.id)).resolves.toBeNull();
  });

  it('uses the key that another process created at the same moment', async () => {
    const { keys, repository } = createSigningKeys();
    const winner = await keys.getTenantCa('t1');

    jest.spyOn(repository, 'findActive').mockResolvedValueOnce(null);

    await expect(keys.getTenantCa('t1')).resolves.toMatchObject({ entity: winner.entity });
  });

  it('does not hide other failures', async () => {
    const { keys, repository } = createSigningKeys();

    jest.spyOn(repository, 'create').mockRejectedValue(new Error('no database'));

    await expect(keys.getTenantCa('t1')).rejects.toThrow('no database');
  });

  it('exports the root certificates and creates the first one', async () => {
    const { keys } = createSigningKeys();
    const pem = await keys.exportRootCertificates('t1');

    expect(pem).toMatch(/^-----BEGIN CERTIFICATE-----[^]+-----END CERTIFICATE-----\n$/);
    await expect(keys.listTrustedRoots('t1')).resolves.toHaveLength(1);
    await expect(keys.listTrustedRoots('t2')).resolves.toEqual([]);
  });

  it('lists keys with the given filter', async () => {
    const { keys, repository } = createSigningKeys();
    const list = jest.fn().mockResolvedValue({ items: [], total: 0 });

    Object.assign(repository, { list });

    await expect(keys.listKeys('t1', { search: 'x' }, 20, 40)).resolves.toEqual({ items: [], total: 0 });
    expect(list).toHaveBeenCalledWith('t1', { search: 'x' }, 20, 40);
  });
});
