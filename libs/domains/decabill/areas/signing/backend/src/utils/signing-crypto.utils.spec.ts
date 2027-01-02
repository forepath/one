import {
  buildDistinguishedName,
  certificateFingerprint,
  createLeafCertificate,
  createRootCertificate,
  exportSigningKey,
  importSigningKey,
  isIssuedBy,
  signDetachedRaw,
  verifyDetachedRaw,
} from './signing-crypto.utils';

describe('signing crypto', () => {
  const now = new Date('2026-01-01T00:00:00Z');

  it('writes the name of a subject and escapes special characters', () => {
    expect(buildDistinguishedName({ commonName: 'Doe, Jane', organization: 'A+B' })).toBe('CN=Doe\\, Jane, O=A\\+B');
    expect(buildDistinguishedName({ commonName: '', organization: ' ' })).toBe('CN=Unnamed');
  });

  it('never lets a certificate outlive its root', async () => {
    const root = await createRootCertificate({ commonName: 'Root' }, 10, now);
    const leaf = await createLeafCertificate({ commonName: 'Leaf', email: ' a@example.com ' }, root, 100, now);

    expect(root.certificate.notAfter.toISOString()).toBe('2026-01-11T00:00:00.000Z');
    expect(leaf.certificate.notAfter).toEqual(root.certificate.notAfter);
    expect(leaf.certificate.issuer).toBe(root.certificate.subject);
  });

  it('stores a key and loads it again, also without the private part', async () => {
    const root = await createRootCertificate({ commonName: 'Root' }, 10, now);
    const stored = await exportSigningKey(root);
    const loaded = await importSigningKey(stored);
    const publicOnly = await importSigningKey({ ...stored, privateKeyPkcs8: null });
    const data = Buffer.from('data');
    const signature = await signDetachedRaw(loaded.privateKey, data);

    expect(stored.fingerprint).toBe(certificateFingerprint(root.certificate));
    expect(loaded.privateKey.extractable).toBe(false);
    expect(publicOnly.privateKey).toBeUndefined();
    await expect(verifyDetachedRaw(publicOnly.publicKey, data, signature)).resolves.toBe(true);
    await expect(verifyDetachedRaw(publicOnly.publicKey, Buffer.from('dat4'), signature)).resolves.toBe(false);
  });

  it('accepts only certificates of the root that are valid at the time', async () => {
    const root = await createRootCertificate({ commonName: 'Root' }, 10, now);
    const sameName = await createRootCertificate({ commonName: 'Root' }, 10, now);
    const other = await createRootCertificate({ commonName: 'Other' }, 10, now);
    const { certificate } = await createLeafCertificate({ commonName: 'Leaf' }, root, 5, now);
    const during = new Date('2026-01-02T00:00:00Z');

    await expect(isIssuedBy(certificate, root.certificate, during)).resolves.toBe(true);
    await expect(isIssuedBy(certificate, root.certificate, new Date('2026-01-09T00:00:00Z'))).resolves.toBe(false);
    await expect(isIssuedBy(certificate, sameName.certificate, during)).resolves.toBe(false);
    await expect(isIssuedBy(certificate, other.certificate, during)).resolves.toBe(false);
  });
});
