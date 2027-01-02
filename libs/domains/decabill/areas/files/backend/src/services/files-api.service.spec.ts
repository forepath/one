import { createStoredFile, TEST_FILE_ID } from '../testing/stored-files.testing';

import { FilesApiService } from './files-api.service';

describe('FilesApiService', () => {
  const row = createStoredFile({ contentSha256: 'abc', signature: 'sig' });
  const record = {
    id: TEST_FILE_ID,
    shas: { short: 'abcdef1', long: row.longSha },
    tenantId: 'default',
    scope: row.scope,
    storageKey: 'sub/a.pdf',
    contentSha256: 'abc',
    signed: true,
    createdAt: row.createdAt,
  };
  const storedFiles = { findById: jest.fn(), countPending: jest.fn().mockResolvedValue(4) };
  const registry = {
    reserve: jest.fn().mockResolvedValue({ id: TEST_FILE_ID, shas: record.shas }),
    registerFromBuffer: jest.fn().mockResolvedValue(row),
    findByScopeKey: jest.fn(),
    listByDocumentId: jest.fn(),
  };
  const authenticity = { checkContent: jest.fn().mockResolvedValue({ contentSha256: 'abc', file: record }) };
  const api = new FilesApiService(
    storedFiles as never,
    registry as never,
    { isEnabled: () => true } as never,
    authenticity as never,
  );

  it('registers files and gives back records without the signature itself', async () => {
    const input = { tenantId: 'default', scope: row.scope, storageKey: 'sub/a.pdf', content: Buffer.from('x') };

    await expect(api.reserve('default', row.scope, 'sub/a.pdf')).resolves.toEqual({
      id: TEST_FILE_ID,
      shas: record.shas,
    });
    await expect(api.registerFromBuffer(input)).resolves.toEqual(record);
    expect(registry.registerFromBuffer).toHaveBeenCalledWith(input);
  });

  it('finds files by place and by id', async () => {
    const filter = { scopes: [row.scope], tenantId: 'default' };

    registry.findByScopeKey.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    storedFiles.findById.mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    await expect(api.findByScopeKey(row.scope, 'sub/a.pdf')).resolves.toEqual(record);
    await expect(api.findByScopeKey(row.scope, 'other')).resolves.toBeNull();
    await expect(api.findById(TEST_FILE_ID, filter)).resolves.toEqual(record);
    expect(storedFiles.findById).toHaveBeenCalledWith(TEST_FILE_ID, filter);
    await expect(api.findById('other', filter)).resolves.toBeNull();
  });

  it('lists files of a document id only within the tenant', async () => {
    registry.listByDocumentId.mockResolvedValue([row, createStoredFile({ tenantId: 'acme' })]);

    await expect(api.listByDocumentId('default', 'abcdef1')).resolves.toEqual([record]);
  });

  it('answers whether files are signed, authentic and complete', async () => {
    expect(api.isSigningEnabled()).toBe(true);
    await expect(api.checkAuthenticity('default', Buffer.from('x'))).resolves.toEqual({
      contentSha256: 'abc',
      file: record,
    });
    await expect(api.countPendingBackfill()).resolves.toBe(4);
  });
});
