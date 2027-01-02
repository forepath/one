import { createStoredFile, TEST_FILE_ID } from '../testing/stored-files.testing';

import { deriveStoredFileLongSha } from './stored-file-hash.utils';
import {
  applyContentHashes,
  storedFileKey,
  toSignatureEnvelope,
  toStoredFileRecord,
  toStoredFileShas,
} from './stored-file-row.utils';

describe('entries of the register', () => {
  it('uses the same key for both kinds of slashes', () => {
    expect(storedFileKey('a', 'x\\y.pdf')).toBe('a::x/y.pdf');
  });

  it('derives the document id while it is not stored yet', () => {
    expect(toStoredFileShas(createStoredFile())).toEqual({ short: 'abcdef1', long: 'abcdef1'.padEnd(40, '0') });
    expect(toStoredFileShas(createStoredFile({ longSha: '' })).long).toBe(deriveStoredFileLongSha(TEST_FILE_ID));
  });

  it('tells other areas whether a file is signed, but not how', () => {
    const record = toStoredFileRecord(createStoredFile({ signature: 'sig' }));

    expect(record).toMatchObject({ id: TEST_FILE_ID, contentSha256: null, signed: true });
    expect(record).not.toHaveProperty('signature');
  });

  it('has something to sign as soon as all hashes are known', () => {
    const row = createStoredFile();

    expect(toSignatureEnvelope(row)).toBeNull();
    applyContentHashes(row, Buffer.from('pdf'));
    expect(row.byteSize).toBe('3');
    expect(toSignatureEnvelope(row)).toMatchObject({
      tenantId: 'default',
      storageKey: 'sub/a.pdf',
      contentSha256: row.contentSha256,
      byteSize: '3',
      registryFileId: TEST_FILE_ID,
    });
  });
});
