import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import { StoredFileEntity } from '../entities/stored-file.entity';
import { computeStoredFileContentHashes, deriveStoredFileLongSha } from '../utils/stored-file-hash.util';
import { signStoredFileV1, verifyStoredFileV1 } from '../utils/stored-file-signature.util';

import { StoredFileRegistryService } from './stored-file-registry.service';

describe('StoredFileRegistryService', () => {
  const secret = 'unit-test-signing-secret';

  function createService(overrides?: {
    findOne?: jest.Mock;
    save?: jest.Mock;
    create?: jest.Mock;
    find?: jest.Mock;
    count?: jest.Mock;
    readFile?: jest.Mock;
    getSecret?: jest.Mock;
  }) {
    const storedFiles = {
      findOne: overrides?.findOne ?? jest.fn().mockResolvedValue(null),
      save: overrides?.save ?? jest.fn(async (row: StoredFileEntity) => row),
      create: overrides?.create ?? jest.fn((input: Partial<StoredFileEntity>) => ({ ...input }) as StoredFileEntity),
      find: overrides?.find ?? jest.fn().mockResolvedValue([]),
      count: overrides?.count ?? jest.fn().mockResolvedValue(0),
    };
    const fileStorage = {
      readFile: overrides?.readFile ?? jest.fn(),
    };
    const signingConfig = {
      currentKey: () => null,
      keyById: () => null,
      legacySecret(this: { getSecret: () => string | null }) {
        return this.getSecret();
      },
      getSecret: overrides?.getSecret ?? jest.fn().mockReturnValue(secret),
    };

    return {
      service: new StoredFileRegistryService(storedFiles as never, fileStorage as never, signingConfig as never),
      storedFiles,
      fileStorage,
      signingConfig,
    };
  }

  it('publishes file.created for the first content of a key (also after reserve), not for regenerated content', async () => {
    const publishFileCreated = jest.fn();
    const base = { tenantId: 'default', scope: FileStorageScope.customerInvoices, storageKey: 'sub/a.pdf' };
    const reservedRow = { ...base, id: '33333333-3333-3333-3333-333333333333', longSha: 'x', contentSha256: null };
    const filledRow = { ...base, id: '44444444-4444-4444-4444-444444444444', longSha: 'y', contentSha256: 'abc' };
    const findOne = jest.fn().mockResolvedValueOnce(reservedRow).mockResolvedValueOnce(filledRow);
    const storedFiles = {
      findOne,
      save: jest.fn(async (row: StoredFileEntity) => row),
      create: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
    };
    const service = new StoredFileRegistryService(
      storedFiles as never,
      { readFile: jest.fn() } as never,
      {
        currentKey: () => null,
        keyById: () => null,
        legacySecret: () => secret,
        getSecret: jest.fn().mockReturnValue(secret),
      } as never,
      { publishFileCreated } as never,
    );
    const input = {
      tenantId: 'default',
      scope: FileStorageScope.customerInvoices,
      storageKey: 'sub/a.pdf',
      content: Buffer.from('pdf-bytes'),
    };

    await service.registerFromBuffer(input);
    await service.registerFromBuffer(input);

    expect(publishFileCreated).toHaveBeenCalledTimes(1);
    expect(publishFileCreated).toHaveBeenCalledWith(expect.objectContaining({ id: reservedRow.id }));
  });

  it('registerFromBuffer hashes content and signs with tenant envelope', async () => {
    const saved: StoredFileEntity[] = [];
    const { service, storedFiles } = createService({
      save: jest.fn(async (row: StoredFileEntity) => {
        if (!row.id) {
          row.id = '11111111-1111-1111-1111-111111111111';
        }

        saved.push({ ...row });

        return row;
      }),
    });
    const row = await service.registerFromBuffer({
      tenantId: 'default',
      scope: FileStorageScope.customerInvoices,
      storageKey: 'sub/a.pdf',
      content: Buffer.from('pdf-bytes'),
    });

    expect(row.contentSha256).toHaveLength(64);
    expect(row.byteSize).toBe(String(Buffer.from('pdf-bytes').length));
    expect(row.signature).toHaveLength(64);
    expect(row.signatureAlg).toBe('hmac-sha256');
    expect(row.signatureVersion).toBe('v1');
    expect(row.longSha).toBe(deriveStoredFileLongSha(row.id));
    expect(storedFiles.create).toHaveBeenCalled();
  });

  it('verifyFromStorage fails closed when tenant-bound signature mismatches', async () => {
    const content = Buffer.from('pdf-bytes');
    const { service } = createService({
      getSecret: jest.fn().mockReturnValue(secret),
      readFile: jest.fn().mockResolvedValue(content),
      save: jest.fn(async (row: StoredFileEntity) => {
        row.id = '11111111-1111-1111-1111-111111111111';

        return row;
      }),
    });
    const registered = await service.registerFromBuffer({
      tenantId: 'default',
      scope: FileStorageScope.customerInvoices,
      storageKey: 'sub/a.pdf',
      content,
    });

    registered.tenantId = 'other-tenant';

    await expect(service.verifyFromStorage(registered)).resolves.toBe(false);
  });

  it('findMapForKeys indexes by scope and storage key', async () => {
    const row = {
      id: '11111111-1111-1111-1111-111111111111',
      scope: FileStorageScope.customerOffers,
      storageKey: 'user/offer.pdf',
      longSha: 'a'.repeat(40),
      tenantId: 'default',
    } as StoredFileEntity;
    const { service } = createService({
      find: jest.fn().mockResolvedValue([row]),
    });
    const map = await service.findMapForKeys([
      { scope: FileStorageScope.customerOffers, storageKey: 'user/offer.pdf' },
    ]);

    expect(map.get(service.cacheKey(FileStorageScope.customerOffers, 'user/offer.pdf'))).toBe(row);
  });

  it('reserve creates a row and returns identity short SHA', async () => {
    const { service } = createService({
      save: jest.fn(async (row: StoredFileEntity) => {
        if (!row.id) {
          row.id = '22222222-2222-2222-2222-222222222222';
        }

        return row;
      }),
    });
    const reserved = await service.reserve('default', FileStorageScope.customerInvoices, 'sub/a.pdf');

    expect(reserved.id).toBe('22222222-2222-2222-2222-222222222222');
    expect(reserved.shas.short).toHaveLength(7);
    expect(reserved.shas.long).toBe(deriveStoredFileLongSha(reserved.id));
  });

  it('verifyFromBuffer validates upload digests and HMAC without storage reads', async () => {
    const content = Buffer.from('pdf-bytes');
    const { service, fileStorage } = createService({
      save: jest.fn(async (row: StoredFileEntity) => {
        row.id = '11111111-1111-1111-1111-111111111111';

        return row;
      }),
    });
    const registered = await service.registerFromBuffer({
      tenantId: 'default',
      scope: FileStorageScope.customerInvoices,
      storageKey: 'sub/a.pdf',
      content,
    });

    expect(service.verifyFromBuffer(registered, content)).toBe(true);
    expect(service.verifyFromBuffer(registered, Buffer.from('tampered'))).toBe(false);
    expect(fileStorage.readFile).not.toHaveBeenCalled();
  });

  it('findByDocumentId looks up by short prefix or full long SHA', async () => {
    const row = {
      id: '11111111-1111-1111-1111-111111111111',
      longSha: 'abcdef1' + '0'.repeat(33),
      tenantId: 'default',
    } as StoredFileEntity;
    const find = jest.fn().mockResolvedValue([row]);
    const { service } = createService({ find });

    await expect(service.findByDocumentId('abcdef1')).resolves.toEqual([row]);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ longSha: expect.anything() }),
      }),
    );

    find.mockClear();
    await expect(service.findByDocumentId(row.longSha)).resolves.toEqual([row]);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { longSha: row.longSha },
      }),
    );

    await expect(service.findByDocumentId('not-hex')).resolves.toEqual([]);
  });

  it('findByContentSha256 returns matching rows', async () => {
    const row = {
      id: '11111111-1111-1111-1111-111111111111',
      contentSha256: 'abc',
      tenantId: 'default',
    } as StoredFileEntity;
    const find = jest.fn().mockResolvedValue([row]);
    const { service } = createService({ find });

    await expect(service.findByContentSha256('abc')).resolves.toEqual([row]);
    expect(find).toHaveBeenCalled();
  });

  describe('renameScope', () => {
    const hashes = computeStoredFileContentHashes(Buffer.from('report'));
    const signedRow = (id: string, scope: string, signWith = secret): StoredFileEntity => {
      const row = Object.assign(new StoredFileEntity(), {
        id,
        tenantId: 'decabill',
        scope,
        storageKey: `sub/${id}-time-report.pdf`,
        contentMd5: hashes.md5,
        contentSha1: hashes.sha1,
        contentSha256: hashes.sha256,
        contentSha512: hashes.sha512,
        byteSize: String(hashes.byteSize),
      });

      row.signature = signStoredFileV1(signWith, {
        tenantId: row.tenantId,
        scope,
        storageKey: row.storageKey,
        contentMd5: hashes.md5,
        contentSha1: hashes.sha1,
        contentSha256: hashes.sha256,
        contentSha512: hashes.sha512,
        byteSize: row.byteSize ?? '',
        registryFileId: id,
      });

      return row;
    };
    const envelope = (row: StoredFileEntity, scope: string) => ({
      tenantId: row.tenantId,
      scope,
      storageKey: row.storageKey,
      contentMd5: hashes.md5,
      contentSha1: hashes.sha1,
      contentSha256: hashes.sha256,
      contentSha512: hashes.sha512,
      byteSize: row.byteSize ?? '',
      registryFileId: row.id,
    });

    it('moves rows to the new scope and re-signs the ones that verify (digests unchanged)', async () => {
      const good = signedRow('a', 'customerTimesheets');
      const forged = signedRow('b', 'customerTimesheets', 'another-secret');
      const unsigned = Object.assign(new StoredFileEntity(), {
        id: 'c',
        tenantId: 'decabill',
        scope: 'customerTimesheets',
        storageKey: 'sub/c.pdf',
      });
      const update = jest.fn().mockResolvedValue({ affected: 1 });
      const { service, storedFiles } = createService({ find: jest.fn().mockResolvedValue([good, forged, unsigned]) });

      Object.assign(storedFiles, { update });

      const summary = await service.renameScope('customerTimesheets', 'customerEffortReports');

      expect(summary).toEqual({ moved: 3, resigned: 1, unverified: 1, skipped: 0 });
      // Conditional on the old scope: a second process does not move a row twice.
      expect(update).toHaveBeenCalledWith(
        { id: 'a', scope: 'customerTimesheets' },
        expect.objectContaining({ scope: 'customerEffortReports' }),
      );

      const resigned = update.mock.calls.find(([where]) => where.id === 'a')[1];

      expect(verifyStoredFileV1(secret, envelope(good, 'customerEffortReports'), resigned.signature)).toBe(true);
      expect(resigned.signature).not.toBe(good.signature);
      // A row that did not verify is not laundered: no new signature.
      expect(update.mock.calls.find(([where]) => where.id === 'b')[1]).toEqual({ scope: 'customerEffortReports' });
      expect(update.mock.calls.find(([where]) => where.id === 'c')[1]).toEqual({ scope: 'customerEffortReports' });
    });

    it('leaves signed rows in place without a signing secret and counts rows another process already moved', async () => {
      const good = signedRow('a', 'customerTimesheets');
      const unsigned = Object.assign(new StoredFileEntity(), {
        id: 'c',
        tenantId: 'decabill',
        scope: 'customerTimesheets',
        storageKey: 'sub/c.pdf',
      });
      const update = jest.fn().mockResolvedValue({ affected: 0 });
      const { service, storedFiles } = createService({
        find: jest.fn().mockResolvedValue([good, unsigned]),
        getSecret: jest.fn().mockReturnValue(null),
      });

      Object.assign(storedFiles, { update });

      const summary = await service.renameScope('customerTimesheets', 'customerEffortReports');

      expect(summary).toEqual({ moved: 0, resigned: 0, unverified: 0, skipped: 1 });
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith({ id: 'c', scope: 'customerTimesheets' }, { scope: 'customerEffortReports' });
    });
  });

  it('signs v2 with the current key-ring key and verifies by key id after rotation', async () => {
    const ring = [
      { kid: 'k2', secret: 'second-secret-0123456789' },
      { kid: 'k1', secret: 'first-secret-0123456789' },
    ];
    let current = ring[1];
    const signingConfig = {
      getSecret: () => current.secret,
      currentKey: () => current,
      keyById: (kid: string) => ring.find((key) => key.kid === kid) ?? null,
      legacySecret: () => null,
    };
    const content = Buffer.from('pdf-v2');
    const saved: StoredFileEntity[] = [];
    const storedFiles = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((row: StoredFileEntity) => Object.assign(new StoredFileEntity(), row)),
      save: jest.fn(async (row: StoredFileEntity) => {
        row.id ||= '22222222-2222-2222-2222-222222222222';
        saved.push(row);

        return row;
      }),
    };
    const service = new StoredFileRegistryService(
      storedFiles as never,
      { readFile: jest.fn().mockResolvedValue(content) } as never,
      signingConfig as never,
    );
    const row = await service.registerFromBuffer({
      tenantId: 't1',
      scope: 'customerInvoices',
      storageKey: 'a.pdf',
      content,
    });

    expect(row.signatureVersion).toBe('v2');
    expect(row.signatureKid).toBe('k1');

    current = ring[0];

    expect(service.verifyFromBuffer(row, content)).toBe(true);
    expect(service.verifyFromBuffer(row, Buffer.from('other'))).toBe(false);
    expect(service.verifyFromBuffer({ ...row, signatureKid: 'gone' } as StoredFileEntity, content)).toBe(false);
  });
});
