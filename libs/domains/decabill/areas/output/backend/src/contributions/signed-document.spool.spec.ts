import { permanentSpoolError } from '@decabill/output-api';
import { NotFoundException } from '@nestjs/common';

import { createTestJob } from '../testing/output-kinds.testing';
import { createSignedDocument } from '../testing/signed-document.testing';

import { SignedDocumentSpool } from './signed-document.spool';

describe('SignedDocumentSpool', () => {
  const fileStorage = { readFile: jest.fn(async () => Buffer.from('%PDF')) };
  const documents = { findById: jest.fn(async (): Promise<unknown> => createSignedDocument()) };
  const spool = new SignedDocumentSpool(fileStorage as never, documents as never);
  const print = (document?: string) =>
    spool.run(createTestJob({ payload: { documentId: '9b2f8f4e-6a7c-4c1e-9a55-1f2d3c4b5a69', document } }));

  it('prints the signed copy unless the content is asked for', async () => {
    const output = { content: Buffer.from('%PDF'), contentType: 'application/pdf' };

    await expect(print()).resolves.toEqual({ output: { ...output, fileName: 'DOC-2026-00001-signed.pdf' } });
    await expect(print('content')).resolves.toEqual({ output: { ...output, fileName: 'DOC-2026-00001.pdf' } });
    expect(fileStorage.readFile.mock.calls).toEqual([
      ['documentsSigned', 't/DOC-2026-00001/DOC-2026-00001-signed.pdf'],
      ['documentsSigned', 't/DOC-2026-00001/DOC-2026-00001-content.pdf'],
    ]);
  });

  it('ends the job without such a PDF', async () => {
    fileStorage.readFile.mockRejectedValueOnce(new NotFoundException('gone'));
    await expect(print()).rejects.toEqual(permanentSpoolError('gone'));

    documents.findById.mockResolvedValueOnce(createSignedDocument({ finalStorageKey: null }));
    await expect(print('final')).rejects.toEqual(permanentSpoolError('The document has no such PDF'));
    await expect(print('draft')).rejects.toEqual(permanentSpoolError('Invalid download job input'));
  });
});
