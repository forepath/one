import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import { createSignatures, createStoredFile, TEST_FILE_ID } from '../testing/stored-files.testing';
import { deriveStoredFileLongSha } from '../utils/stored-file-hash.utils';
import { storedFileKey } from '../utils/stored-file-row.utils';

import { StoredFileRegistryService } from './stored-file-registry.service';

describe('StoredFileRegistryService', () => {
  const storedFiles = {
    findByScopeKey: jest.fn(),
    create: jest.fn(async (row: Partial<StoredFileEntity>) => createStoredFile({ ...row, longSha: '' })),
    save: jest.fn(async (row: StoredFileEntity) => row),
    listByLongSha: jest.fn(),
    listByShortSha: jest.fn(),
    listByKeys: jest.fn(),
  };
  const tenants: string[] = [];
  const events = { publish: jest.fn(() => void tenants.push(getTenantIdOrDefault())) };
  const service = new StoredFileRegistryService(storedFiles as never, createSignatures(), events as never);
  const input = {
    tenantId: 'acme',
    scope: FileStorageScope.customerInvoices,
    storageKey: 'sub/a.pdf',
    content: Buffer.from('pdf-bytes'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    tenants.length = 0;
    storedFiles.findByScopeKey.mockResolvedValue(null);
  });

  it('keeps the hashes of a new file and signs them', async () => {
    const row = await service.registerFromBuffer({ ...input, storageKey: 'sub\\a.pdf' });

    expect(storedFiles.create).toHaveBeenCalledWith({ tenantId: 'acme', scope: input.scope, storageKey: 'sub/a.pdf' });
    expect(row).toMatchObject({
      contentSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      byteSize: '9',
      signature: expect.stringMatching(/^[a-f0-9]{64}$/),
      longSha: deriveStoredFileLongSha(TEST_FILE_ID),
    });
  });

  it('reports the first content of a key, also of a reserved one, but not new content', async () => {
    storedFiles.findByScopeKey
      .mockResolvedValueOnce(createStoredFile({ contentSha256: null }))
      .mockResolvedValueOnce(createStoredFile({ contentSha256: 'abc' }));

    const row = await service.registerFromBuffer(input);

    await service.registerFromBuffer(input);

    expect(events.publish.mock.calls).toEqual([
      [
        'file.created',
        { tenantId: 'acme', fileId: TEST_FILE_ID, scope: input.scope, sha256: row.contentSha256, byteSize: 9 },
      ],
    ]);
    expect(tenants).toEqual(['acme']);
  });

  it('reserves an entry with its document id', async () => {
    const long = deriveStoredFileLongSha(TEST_FILE_ID);

    await expect(service.reserve('acme', input.scope, input.storageKey)).resolves.toEqual({
      id: TEST_FILE_ID,
      shas: { short: long.slice(0, 7), long },
    });
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('reserves an entry once', async () => {
    storedFiles.findByScopeKey.mockResolvedValue(createStoredFile());

    await expect(service.reserve('acme', input.scope, input.storageKey)).resolves.toMatchObject({ id: TEST_FILE_ID });
    expect(storedFiles.create).not.toHaveBeenCalled();
    expect(storedFiles.save).not.toHaveBeenCalled();
  });

  it('finds files by the short and by the long document id', async () => {
    const row = createStoredFile();

    storedFiles.listByShortSha.mockResolvedValue([row]);
    storedFiles.listByLongSha.mockResolvedValue([row]);

    await expect(service.listByDocumentId(' ABCDEF1 ')).resolves.toEqual([row]);
    expect(storedFiles.listByShortSha).toHaveBeenCalledWith('abcdef1');
    await expect(service.listByDocumentId(row.longSha)).resolves.toEqual([row]);
    expect(storedFiles.listByLongSha).toHaveBeenCalledWith(row.longSha);
    await expect(service.listByDocumentId('not-hex')).resolves.toEqual([]);
  });

  it('maps the entries by scope and storage key', async () => {
    const row = createStoredFile();

    storedFiles.listByKeys.mockResolvedValue([row]);

    const map = await service.mapByKey([row, row]);

    expect(storedFiles.listByKeys).toHaveBeenCalledWith([row.scope], [row.storageKey]);
    expect(map.get(storedFileKey(row.scope, 'sub\\a.pdf'))).toBe(row);
    await expect(service.mapByKey([])).resolves.toEqual(new Map());
  });
});
