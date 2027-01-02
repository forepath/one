jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { StreamableFile } from '@nestjs/common';

import { AdminFileManagerController } from './admin-file-manager.controller';

describe('AdminFileManagerController', () => {
  const service = {
    listDirectory: jest.fn(),
    verifyUploadedFile: jest.fn(),
    downloadByDocumentId: jest.fn(),
    downloadFile: jest.fn(),
    downloadArchive: jest.fn(),
  };
  const controller = new AdminFileManagerController(service as never, service as never, service as never);
  const headers = (file: StreamableFile) => file.getHeaders();

  it('lists a folder of a view', async () => {
    const listing = { path: 'customer', view: 'tenant', entries: [] };

    service.listDirectory.mockResolvedValue(listing);

    await expect(controller.listDirectory('customer', 'tenant', 'acme')).resolves.toBe(listing);
    expect(service.listDirectory).toHaveBeenCalledWith('customer', 'tenant', 'acme');
  });

  it('checks an uploaded file', async () => {
    const document = { buffer: Buffer.from('pdf') };

    service.verifyUploadedFile.mockResolvedValue({ verdict: 'unknown' });

    await expect(controller.verifyFile(document)).resolves.toEqual({ verdict: 'unknown' });
    expect(service.verifyUploadedFile).toHaveBeenCalledWith(document);
  });

  it('sends a file of a document id', async () => {
    service.downloadByDocumentId.mockResolvedValue({
      buffer: Buffer.from('a'),
      fileName: 'a.pdf',
      contentType: 'application/pdf',
    });

    expect(headers(await controller.downloadByDocumentId('abcdef1'))).toMatchObject({
      type: 'application/pdf',
      disposition: 'attachment; filename="a.pdf"',
    });
    expect(service.downloadByDocumentId).toHaveBeenCalledWith('abcdef1');
  });

  it('sends a file with an unknown type as bytes', async () => {
    service.downloadFile.mockResolvedValue({ buffer: Buffer.from('a'), fileName: 'a.bin' });

    expect(headers(await controller.downloadFile('p/a.bin', 'tenant', 'acme'))).toMatchObject({
      type: 'application/octet-stream',
      disposition: 'attachment; filename="a.bin"',
    });
    expect(service.downloadFile).toHaveBeenCalledWith('p/a.bin', 'tenant', 'acme');
  });

  it('sends a folder as an archive', async () => {
    service.downloadArchive.mockResolvedValue({
      buffer: Buffer.from('PK'),
      fileName: 'p.zip',
      contentType: 'application/zip',
    });

    expect(headers(await controller.downloadArchive('p', 'unified'))).toMatchObject({
      type: 'application/zip',
      disposition: 'attachment; filename="p.zip"',
    });
    expect(service.downloadArchive).toHaveBeenCalledWith('p', 'unified', undefined);
  });
});
