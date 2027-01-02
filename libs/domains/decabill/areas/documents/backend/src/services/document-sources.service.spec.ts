import { DOCUMENT_UPLOAD_MAX_BYTES, DocumentFieldType } from '@decabill/documents-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { PDFDocument, PDFName } from 'pdf-lib';

import { DOCUMENT_SOURCE_MAX_PAGES } from '../constants/document-sources.constants';

import { DocumentSourcesService } from './document-sources.service';

async function pdfWithSignatureField(pages = 2): Promise<Buffer> {
  const document = await PDFDocument.create();

  for (let i = 0; i < pages; i += 1) document.addPage([600, 800]);

  const page = document.getPage(0);
  const widget = document.context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: document.context.obj('Signature1') as never,
    Rect: [60, 80, 300, 160],
    P: page.ref,
  });
  const widgetRef = document.context.register(widget);

  page.node.set(PDFName.of('Annots'), document.context.obj([widgetRef]));

  return Buffer.from(await document.save());
}

describe('DocumentSourcesService', () => {
  const fileStorage = { writeFile: jest.fn(), readFile: jest.fn() };
  const storedFiles = { registerFromBuffer: jest.fn(), findById: jest.fn() };
  const service = new DocumentSourcesService(fileStorage as never, storedFiles as never);

  beforeEach(() => {
    jest.clearAllMocks();
    storedFiles.registerFromBuffer.mockResolvedValue({ id: 'stored-1' });
  });

  it('rewrites the PDF without form widgets, archives it and suggests signature fields', async () => {
    const result = await service.upload({ buffer: await pdfWithSignatureField(), originalname: '../Vertrag ä.pdf' });

    expect(result).toEqual({
      storedFileId: 'stored-1',
      pageCount: 2,
      fileName: 'Vertrag ä.pdf',
      suggestedFields: [
        { type: DocumentFieldType.SIGNATURE, page: 1, x: 0.1, y: 0.8, w: 0.4, h: 0.1, name: 'Signature1' },
      ],
    });

    const [scope, key, content] = fileStorage.writeFile.mock.calls[0] as [string, string, Buffer];

    expect(scope).toBe(FileStorageScope.documentSources);
    expect(key).toMatch(/^default\/\d{4}\/[0-9a-f-]{36}\.pdf$/);
    expect(storedFiles.registerFromBuffer).toHaveBeenCalledWith(
      expect.objectContaining({ scope: FileStorageScope.documentSources, storageKey: key, content }),
    );

    const rewritten = await PDFDocument.load(content);

    expect(rewritten.getPageCount()).toBe(2);
    expect(rewritten.getPage(0).node.get(PDFName.of('Annots'))).toBeUndefined();
    expect(content.toString('latin1')).not.toContain('/FT /Sig');
  });

  it('rejects missing, oversized, non-PDF and broken files', async () => {
    await expect(service.upload(undefined)).rejects.toThrow(BadRequestException);
    await expect(
      service.upload({ buffer: Buffer.from('%PDF-1.7'), size: DOCUMENT_UPLOAD_MAX_BYTES + 1 }),
    ).rejects.toThrow(PayloadTooLargeException);
    await expect(service.upload({ buffer: Buffer.from('GIF89a not a pdf') })).rejects.toThrow('Only PDF files');
    await expect(service.upload({ buffer: Buffer.from('%PDF-1.7\ngarbage') })).rejects.toThrow(BadRequestException);
    expect(fileStorage.writeFile).not.toHaveBeenCalled();
  });

  it('limits the page count', async () => {
    const document = await PDFDocument.create();

    for (let i = 0; i <= DOCUMENT_SOURCE_MAX_PAGES; i += 1) document.addPage([100, 100]);

    await expect(service.normalize(Buffer.from(await document.save()))).rejects.toThrow('at most');
  });

  it('serves sources of the tenant only and checks page counts', async () => {
    storedFiles.findById.mockResolvedValue(null);
    await expect(service.read('foreign')).rejects.toThrow(NotFoundException);
    expect(storedFiles.findById).toHaveBeenCalledWith('foreign', {
      scopes: expect.arrayContaining([FileStorageScope.documentSources]),
      tenantId: 'default',
    });

    const pdf = await pdfWithSignatureField(3);

    storedFiles.findById.mockResolvedValue({
      id: 'src-1',
      scope: FileStorageScope.documentSources,
      storageKey: 'default/2026/x.pdf',
      contentSha256: 'abc',
    });
    fileStorage.readFile.mockResolvedValue(pdf);

    await expect(
      service.validateSources([
        { blockId: 'p1', storedFileId: 'src-1', pageCount: 3 },
        { blockId: 'p2', storedFileId: 'src-1', pageCount: 2 },
      ]),
    ).resolves.toEqual(['block "p2": page count 2 does not match the PDF (3)']);
    // The page count is cached per stored file.
    expect(fileStorage.readFile).toHaveBeenCalledTimes(1);

    storedFiles.findById.mockResolvedValue(null);
    await expect(service.validateSources([{ blockId: 'p3', storedFileId: 'gone', pageCount: 1 }])).resolves.toEqual([
      'block "p3": uploaded PDF not found',
    ]);
  });
});
