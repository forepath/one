import { BadRequestException, NotFoundException } from '@nestjs/common';

import { SignedDocumentPrintsService } from './signed-document-prints.service';

describe('SignedDocumentPrintsService', () => {
  const spooler = { create: jest.fn(async (job: unknown) => job) };
  const documents = { findById: jest.fn() };
  const prints = new SignedDocumentPrintsService(spooler as never, documents as never);

  it('creates a job for the signed copy or the content', async () => {
    documents.findById.mockResolvedValue({ number: 'DOC-1', finalStorageKey: 'f.pdf', contentStorageKey: 'c.pdf' });

    await expect(prints.print('d1', 'final', 'admin-1')).resolves.toEqual({
      kind: 'print.signed_document',
      outputTarget: 'download',
      title: 'Signed document DOC-1',
      payload: { documentId: 'd1', document: 'final' },
      createdByUserId: 'admin-1',
    });
    await expect(prints.print('d1', 'content')).resolves.toMatchObject({
      title: 'Document DOC-1',
      payload: { documentId: 'd1', document: 'content' },
      createdByUserId: null,
    });
  });

  it('refuses what is not there yet', async () => {
    documents.findById.mockResolvedValue({ number: 'DOC-1' });
    await expect(prints.print('d1', 'final')).rejects.toEqual(
      new BadRequestException('The document is not completed yet'),
    );
    await expect(prints.print('d1', 'content')).rejects.toEqual(
      new BadRequestException('The document has not been sent yet'),
    );

    documents.findById.mockResolvedValue(null);
    await expect(prints.print('d1', 'final')).rejects.toBeInstanceOf(NotFoundException);
  });
});
