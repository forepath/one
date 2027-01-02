import type { StoredFileSignatureEnvelopeParts } from '../types/stored-file.types';

import {
  signStoredFileV1,
  signStoredFileV2,
  verifyStoredFileV1,
  verifyStoredFileV2,
} from './stored-file-signature.utils';

const baseParts: StoredFileSignatureEnvelopeParts = {
  tenantId: 'default',
  scope: 'customerInvoices',
  storageKey: 'sub-1/inv.pdf',
  contentMd5: 'm'.repeat(32),
  contentSha1: 'a'.repeat(40),
  contentSha256: 'b'.repeat(64),
  contentSha512: 'c'.repeat(128),
  byteSize: 12,
  registryFileId: '11111111-1111-1111-1111-111111111111',
};

describe('signatures of stored files', () => {
  const secret = 'test-signing-secret';

  it('signs and verifies a valid envelope', () => {
    const signature = signStoredFileV1(secret, baseParts);

    expect(signature).toHaveLength(64);
    expect(verifyStoredFileV1(secret, baseParts, signature)).toBe(true);
  });

  it('fails when tenant differs', () => {
    const signature = signStoredFileV1(secret, baseParts);

    expect(verifyStoredFileV1(secret, { ...baseParts, tenantId: 'other' }, signature)).toBe(false);
  });

  it('fails when content digest differs', () => {
    const signature = signStoredFileV1(secret, baseParts);

    expect(verifyStoredFileV1(secret, { ...baseParts, contentSha256: 'd'.repeat(64) }, signature)).toBe(false);
  });

  it('names the key in a signature of a key ring', () => {
    const signature = signStoredFileV2(secret, 'k1', baseParts);

    expect(verifyStoredFileV2(secret, 'k1', baseParts, signature)).toBe(true);
    expect(verifyStoredFileV2(secret, 'k2', baseParts, signature)).toBe(false);
    expect(verifyStoredFileV2(secret, 'k1', baseParts, 'short')).toBe(false);
    expect(verifyStoredFileV1(secret, baseParts, signature)).toBe(false);
  });
});
