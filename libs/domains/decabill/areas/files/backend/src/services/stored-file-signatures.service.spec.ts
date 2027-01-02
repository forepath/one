import { createSignatures, createStoredFile, TEST_SECRET } from '../testing/stored-files.testing';
import { applyContentHashes } from '../utils/stored-file-row.utils';

describe('StoredFileSignaturesService', () => {
  const content = Buffer.from('pdf-bytes');
  const signedFile = (signatures = createSignatures()) => {
    const row = createStoredFile();

    applyContentHashes(row, content);
    signatures.sign(row);

    return row;
  };

  it('signs with the single secret as v1', () => {
    expect(createSignatures().isEnabled()).toBe(true);
    expect(signedFile()).toMatchObject({
      signature: expect.stringMatching(/^[a-f0-9]{64}$/),
      signatureAlg: 'hmac-sha256',
      signatureVersion: 'v1',
      signatureKid: null,
      signedAt: expect.any(Date),
    });
  });

  it('signs with the first key of the ring as v2, and still checks by the id of the key after a change', () => {
    const first = { kid: 'k1', secret: 'first-secret-0123456789' };
    const second = { kid: 'k2', secret: 'second-secret-0123456789' };
    const row = signedFile(createSignatures({ keys: [first], secret: null }));
    const rotated = createSignatures({ keys: [second, first], secret: null });

    expect(row).toMatchObject({ signatureVersion: 'v2', signatureKid: 'k1' });
    expect(rotated.matchesContent(row, content)).toBe(true);
    expect(rotated.matchesContent(row, Buffer.from('other'))).toBe(false);
    expect(rotated.hasValidSignature(createStoredFile({ ...row, signatureKid: 'gone' }))).toBe(false);
  });

  it('checks older signatures with the single secret next to a key ring', () => {
    const row = signedFile();
    const keys = [{ kid: 'k1', secret: 'first-secret-0123456789' }];

    expect(createSignatures({ keys, secret: TEST_SECRET }).matchesContent(row, content)).toBe(true);
    expect(createSignatures({ keys, secret: null }).matchesContent(row, content)).toBe(false);
  });

  it('does not sign without a key or without content', () => {
    const empty = createStoredFile();

    createSignatures().sign(empty);

    expect(empty.signature).toBeUndefined();
    expect(signedFile(createSignatures({ secret: null })).signature).toBeUndefined();
    expect(createSignatures({ secret: null }).isEnabled()).toBe(false);
  });

  it('checks an upload without reading the storage', async () => {
    const readFile = jest.fn().mockResolvedValue(content);
    const signatures = createSignatures({ readFile });
    const row = signedFile(signatures);

    expect(signatures.matchesContent(row, content)).toBe(true);
    expect(signatures.matchesContent(row, Buffer.from('tampered'))).toBe(false);
    expect(readFile).not.toHaveBeenCalled();
    await expect(signatures.matchesStoredFile(row)).resolves.toBe(true);
    expect(readFile).toHaveBeenCalledWith(row.scope, row.storageKey);
  });

  it('refuses a file that was moved to another tenant, and one without signature', async () => {
    const readFile = jest.fn().mockResolvedValue(content);
    const signatures = createSignatures({ readFile });

    await expect(
      signatures.matchesStoredFile(createStoredFile({ ...signedFile(), tenantId: 'other-tenant' })),
    ).resolves.toBe(false);
    readFile.mockClear();
    await expect(signatures.matchesStoredFile(createStoredFile())).resolves.toBe(false);
    expect(readFile).not.toHaveBeenCalled();
  });
});
