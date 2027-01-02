jest.mock('../utils/zip.utils', () => ({ createZip: jest.fn(async () => Buffer.from('PK')) }));

import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common';

import { ADMIN_FILE_MANAGER_MAX_ARCHIVE_BYTES } from '../constants/file-explorer.constants';
import type { StoredFileEntity } from '../entities/stored-file.entity';
import { createStoredFile } from '../testing/stored-files.testing';
import { toListedFile } from '../utils/file-listing.utils';
import { createZip } from '../utils/zip.utils';

import { FileDownloadService } from './file-download.service';

describe('FileDownloadService', () => {
  const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const views = {
    resolveView: jest.fn(() => 'tenant'),
    listFiles: jest.fn(),
    filterReadable: jest.fn((rows: StoredFileEntity[]) => rows.filter(({ tenantId }) => tenantId === 'default')),
  };
  const registry = { findByScopeKey: jest.fn(), listByDocumentId: jest.fn() };
  const signatures = { isEnabled: jest.fn(), matchesStoredFile: jest.fn() };
  const fileStorage = { readFile: jest.fn() };
  const service = new FileDownloadService(views as never, registry as never, signatures as never, fileStorage as never);
  const scope = FileStorageScope.customerInvoices;
  const showFiles = (...storageKeys: string[]) =>
    views.listFiles.mockResolvedValue(
      storageKeys.map((storageKey) => toListedFile({ tenantId: 'default', scope, storageKey })),
    );

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    registry.findByScopeKey.mockResolvedValue(null);
    signatures.isEnabled.mockReturnValue(false);
    fileStorage.readFile.mockResolvedValue(Buffer.from('pdf'));
    showFiles('sub-1/a.pdf', 'sub-1/b.pdf', 'sub-10/c.pdf');
  });
  afterAll(() => jest.restoreAllMocks());

  it('reads a file that the view lists', async () => {
    await expect(service.downloadFile('customer/invoices/sub-1/a.pdf', 'tenant', 'acme')).resolves.toEqual({
      buffer: Buffer.from('pdf'),
      fileName: 'a.pdf',
      contentType: 'application/pdf',
    });
    expect(views.listFiles).toHaveBeenCalledWith('tenant', 'acme');
    expect(fileStorage.readFile).toHaveBeenCalledWith(scope, 'sub-1/a.pdf');
  });

  it('does not read anything else', async () => {
    await expect(service.downloadFile('customer/invoices/missing.pdf')).rejects.toBeInstanceOf(NotFoundException);
    expect(fileStorage.readFile).not.toHaveBeenCalled();
  });

  it('only logs a wrong or missing signature', async () => {
    signatures.isEnabled.mockReturnValue(true);
    registry.findByScopeKey
      .mockResolvedValueOnce(createStoredFile({ signature: 'abc' }))
      .mockResolvedValueOnce(createStoredFile());
    signatures.matchesStoredFile.mockResolvedValue(false);

    const path = 'customer/invoices/sub-1/a.pdf';

    await expect(service.downloadFile(path)).resolves.toMatchObject({ fileName: 'a.pdf' });
    expect(error).toHaveBeenCalledWith(expect.stringContaining('verification failed'));
    await expect(service.downloadFile(path)).resolves.toMatchObject({ fileName: 'a.pdf' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('signature pending'));
  });

  it('packs exactly the files below a folder, also with a wrong signature', async () => {
    registry.findByScopeKey.mockResolvedValue(createStoredFile({ signature: 'abc' }));
    signatures.matchesStoredFile.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(service.downloadArchive('customer/invoices/sub-1')).resolves.toEqual({
      buffer: Buffer.from('PK'),
      fileName: 'sub-1.zip',
      contentType: 'application/zip',
    });
    expect(createZip).toHaveBeenCalledWith([
      { name: 'a.pdf', content: Buffer.from('pdf') },
      { name: 'b.pdf', content: Buffer.from('pdf') },
    ]);
  });

  it('packs all files of a tenant', async () => {
    await expect(service.downloadArchive()).resolves.toMatchObject({ fileName: 'files.zip' });
  });

  it('refuses an empty folder, too many files and too much content', async () => {
    await expect(service.downloadArchive('customer/offers')).rejects.toBeInstanceOf(NotFoundException);

    fileStorage.readFile.mockResolvedValue({ byteLength: ADMIN_FILE_MANAGER_MAX_ARCHIVE_BYTES / 2 + 1 });
    await expect(service.downloadArchive('customer')).rejects.toBeInstanceOf(PayloadTooLargeException);

    showFiles(...Array.from({ length: 501 }, (_, index) => `bulk/f-${index}.pdf`));
    await expect(service.downloadArchive('customer')).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  describe('by document id', () => {
    it('reads the only file with this id', async () => {
      registry.listByDocumentId.mockResolvedValue([
        createStoredFile({ storageKey: 'sub/invoice.pdf' }),
        createStoredFile({ tenantId: 'acme' }),
      ]);

      await expect(service.downloadByDocumentId(' ABCDEF1 ')).resolves.toMatchObject({ fileName: 'invoice.pdf' });
      expect(registry.listByDocumentId).toHaveBeenCalledWith('abcdef1');
      expect(fileStorage.readFile).toHaveBeenCalledWith(scope, 'sub/invoice.pdf');
    });

    it.each([
      ['an invalid id', 'xyz', [], BadRequestException],
      ['an unknown id', 'abcdef1', [], NotFoundException],
      ['an id of several files', 'abcdef1', [createStoredFile(), createStoredFile()], BadRequestException],
    ])('refuses %s', async (_case, documentId, rows, expected) => {
      registry.listByDocumentId.mockResolvedValue(rows);

      await expect(service.downloadByDocumentId(documentId)).rejects.toBeInstanceOf(expected);
    });
  });
});
