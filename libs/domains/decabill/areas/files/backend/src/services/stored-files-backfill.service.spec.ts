import { Logger } from '@nestjs/common';

import { createSignatures, createStoredFile } from '../testing/stored-files.testing';

import { StoredFilesBackfillService } from './stored-files-backfill.service';

describe('StoredFilesBackfillService', () => {
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const storedFiles = { listPending: jest.fn(), countPending: jest.fn(), save: jest.fn() };
  const fileStorage = { readFile: jest.fn() };
  const service = new StoredFilesBackfillService(storedFiles as never, createSignatures(), fileStorage as never);

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => warn.mockRestore());

  it('adds hashes and signature and goes on after a missing file', async () => {
    const [lost, found] = [createStoredFile(), createStoredFile({ longSha: '' })];

    storedFiles.listPending.mockResolvedValue([lost, found]);
    fileStorage.readFile.mockRejectedValueOnce(new Error('no file')).mockResolvedValue(Buffer.from('pdf'));

    await expect(service.completePage(20, 2)).resolves.toEqual({ processed: 1, hasMore: true, nextOffset: 22 });
    expect(storedFiles.listPending).toHaveBeenCalledWith(2, 20);
    expect(storedFiles.save.mock.calls).toEqual([[found]]);
    expect(found).toMatchObject({ byteSize: '3', signatureVersion: 'v1', longSha: expect.stringMatching(/^.{40}$/) });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no file'));
  });

  it('ends after a page that is not full', async () => {
    storedFiles.listPending.mockResolvedValue([]);

    await expect(service.completePage(0, 25)).resolves.toEqual({ processed: 0, hasMore: false, nextOffset: 0 });
  });

  it.each([
    [0, false],
    [3, true],
  ])('with %i open files answers %s', async (count, expected) => {
    storedFiles.countPending.mockResolvedValue(count);

    await expect(service.hasPendingFiles()).resolves.toBe(expected);
  });
});
