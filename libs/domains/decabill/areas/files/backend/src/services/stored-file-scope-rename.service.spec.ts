import { Logger } from '@nestjs/common';

import type { StoredFileEntity } from '../entities/stored-file.entity';
import { createSignatures, createStoredFile } from '../testing/stored-files.testing';
import { applyContentHashes } from '../utils/stored-file-row.utils';

import { StoredFileScopeRenameService } from './stored-file-scope-rename.service';

describe('StoredFileScopeRenameService', () => {
  const service = new StoredFileScopeRenameService({} as never, createSignatures());
  const renameScope = jest.spyOn(service, 'renameScope');
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => jest.restoreAllMocks());

  it('moves the files of the former time reports to the effort reports', async () => {
    renameScope.mockResolvedValue({ moved: 2, resigned: 2, unverified: 0, skipped: 0 });

    await service.onApplicationBootstrap();

    expect(renameScope).toHaveBeenCalledTimes(1);
    expect(renameScope).toHaveBeenCalledWith('customerTimesheets', 'customerEffortReports');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('moved=2 resigned=2'));
    expect(warn).not.toHaveBeenCalled();
  });

  it('stays quiet when nothing has to move', async () => {
    renameScope.mockResolvedValue({ moved: 0, resigned: 0, unverified: 0, skipped: 0 });

    await service.onApplicationBootstrap();

    expect(log).not.toHaveBeenCalled();
  });

  it('warns about files that were not signed again or kept their scope', async () => {
    renameScope.mockResolvedValue({ moved: 1, resigned: 0, unverified: 1, skipped: 1 });

    await service.onApplicationBootstrap();

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('does not stop the start when the rename fails', async () => {
    renameScope.mockRejectedValue(new Error('no table'));

    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('no table'));
  });

  describe('renameScope', () => {
    const from = 'customerTimesheets';
    const to = 'customerEffortReports';
    const signatures = createSignatures();
    const signedFile = (id: string, signer = signatures): StoredFileEntity => {
      const row = createStoredFile({ id, scope: from, storageKey: `sub/${id}-time-report.pdf` });

      applyContentHashes(row, Buffer.from('report'));
      signer.sign(row);

      return row;
    };
    const unsigned = createStoredFile({ id: 'c', scope: from });
    const changeScope = jest.fn();
    const renameAll = (rows: StoredFileEntity[], signer = signatures) =>
      new StoredFileScopeRenameService(
        { listByScope: jest.fn().mockResolvedValue(rows), changeScope } as never,
        signer,
      ).renameScope(from, to);

    it('moves files to the new scope and signs the ones that verify again (digests unchanged)', async () => {
      const good = signedFile('a');
      const forged = signedFile('b', createSignatures({ secret: 'another-secret' }));

      changeScope.mockResolvedValue(true);

      await expect(renameAll([good, forged, unsigned])).resolves.toEqual({
        moved: 3,
        resigned: 1,
        unverified: 1,
        skipped: 0,
      });

      const [[id, oldScope, update], ...others] = changeScope.mock.calls;

      // Only from the old scope: a second process does not move a file twice.
      expect([id, oldScope]).toEqual(['a', from]);
      expect(update.signature).not.toBe(good.signature);
      expect(signatures.hasValidSignature(createStoredFile({ ...good, ...update }))).toBe(true);
      // A file that did not verify gets no new signature.
      expect(others).toEqual([
        ['b', from, { scope: to }],
        ['c', from, { scope: to }],
      ]);
    });

    it('leaves signed files in place without a key and does not count files another process moved', async () => {
      changeScope.mockResolvedValue(false);

      await expect(renameAll([signedFile('a'), unsigned], createSignatures({ secret: null }))).resolves.toEqual({
        moved: 0,
        resigned: 0,
        unverified: 0,
        skipped: 1,
      });
      expect(changeScope.mock.calls).toEqual([['c', from, { scope: to }]]);
    });

    it('goes on after a file that cannot be moved', async () => {
      changeScope.mockRejectedValueOnce(new Error('duplicate key')).mockResolvedValue(true);

      await expect(renameAll([unsigned, unsigned])).resolves.toMatchObject({ moved: 1, skipped: 1 });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('duplicate key'));
    });
  });
});
