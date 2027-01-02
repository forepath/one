import { DocumentStatus } from '@decabill/documents-api';
import { isPermanentSpoolError } from '@decabill/output-api';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { createSignedDocument, DELIVERED_AT, SIGNED_AT } from '../testing/signed-document.testing';

import { SignedDocumentDelivery } from './signed-document.delivery';

describe('SignedDocumentDelivery', () => {
  const documents = {
    findById: jest.fn(),
    claimDelivery: jest.fn(async () => true),
    releaseDelivery: jest.fn(async () => true),
    sendFinalCopy: jest.fn(async () => true),
    recordDelivery: jest.fn(),
    publishDelivered: jest.fn(async () => undefined),
  };
  const auditLog = { log: jest.fn() };
  const fileStorage = { readFile: jest.fn(async () => Buffer.from('%PDF-signed')) };
  const delivery = new SignedDocumentDelivery(documents as never, auditLog as never, fileStorage as never);

  beforeEach(() => {
    jest.clearAllMocks();
    documents.findById.mockResolvedValue(createSignedDocument());
  });

  it('is for completed documents of a customer that were not sent', async () => {
    documents.findById.mockResolvedValue(createSignedDocument({ deliveredAt: null }));

    await expect(delivery.getSendable('doc-1')).resolves.toEqual({ userId: 'cust-1', number: 'DOC-2026-00001' });
  });

  it.each([
    [{ status: DocumentStatus.VOIDED }, 'Only completed documents can be sent'],
    [{ finalStorageKey: null }, 'Only completed documents can be sent'],
    [{}, 'Signed document has already been sent'],
    [{ deliveredAt: null, customerUserId: null }, 'The document has no customer to send it to'],
  ])('refuses the others: %j', async (patch, message) => {
    documents.findById.mockResolvedValue(createSignedDocument(patch));

    await expect(delivery.getSendable('doc-1')).rejects.toEqual(new BadRequestException(message));
  });

  it('says that a document is gone', async () => {
    documents.findById.mockResolvedValue(null);

    await expect(delivery.getSendable('doc-1')).rejects.toEqual(new NotFoundException('Document not found'));
    await expect(delivery.getSendable('doc-1', true)).rejects.toEqual(
      new BadRequestException('The document no longer exists'),
    );
  });

  it('marks the document as sent and opens it again', async () => {
    await expect(delivery.claim('doc-1', DELIVERED_AT, 'letter')).resolves.toBe(true);
    await expect(delivery.release('doc-1', DELIVERED_AT)).resolves.toBe(true);

    expect(documents.claimDelivery).toHaveBeenCalledWith('doc-1', DELIVERED_AT, 'letter');
    expect(documents.releaseDelivery).toHaveBeenCalledWith('doc-1', DELIVERED_AT);
  });

  it('emails the signed copy and writes it down', async () => {
    const document = await delivery.open('doc-1', DELIVERED_AT);
    const sent = { sentAt: DELIVERED_AT, spoolJobId: 'job-1', supplementary: false, adminUserId: 'admin-1' };

    await expect(document.sendEmail()).resolves.toBe(true);
    await document.recordSent({ ...sent, channel: 'email' });

    expect(documents.sendFinalCopy).toHaveBeenCalledWith('doc-1');
    expect(documents.publishDelivered).toHaveBeenCalledWith('doc-1', 'email');
    expect(documents.recordDelivery).toHaveBeenCalledWith('doc-1', {
      channel: 'email',
      spoolJobId: 'job-1',
      supplementary: false,
      actorUserId: 'admin-1',
    });
    expect(auditLog.log).toHaveBeenCalledWith({
      process: 'document.send',
      level: 'info',
      message: 'Sent signed document DOC-2026-00001 to the customer',
      userId: 'cust-1',
      correlationId: 'doc-1',
      context: { adminUserId: 'admin-1', documentId: 'doc-1', number: 'DOC-2026-00001' },
    });

    documents.publishDelivered.mockRejectedValueOnce(new Error('down'));
    await document.recordSent({ ...sent, channel: 'letter' });
    expect(auditLog.log).toHaveBeenLastCalledWith(
      expect.objectContaining({
        process: 'document.send_letter',
        message: 'Sent signed document DOC-2026-00001 to the customer as a letter',
      }),
    );
  });

  it('gives the signed PDF and the language of the document for letters', async () => {
    const document = await delivery.open('doc-1', null);

    await expect(document.readLetter()).resolves.toEqual({
      documentNumber: 'DOC-2026-00001',
      documentDate: SIGNED_AT,
      pdfs: [Buffer.from('%PDF-signed')],
    });
    expect(fileStorage.readFile).toHaveBeenCalledWith('documentsSigned', 't/DOC-2026-00001/DOC-2026-00001-signed.pdf');
    await expect(delivery.getLetterCover('doc-1')).resolves.toEqual({ customerReference: null, language: 'de' });
  });

  it.each([
    ['sent again', { deliveredAt: new Date(0) }],
    ['voided', { status: DocumentStatus.VOIDED }],
    ['without a customer', { customerUserId: null }],
    ['gone', null],
  ])('ends the job for a document that is %s', async (_state, patch) => {
    documents.findById.mockResolvedValue(patch && createSignedDocument(patch));

    const error = await delivery.open('doc-1', DELIVERED_AT).catch((reason: unknown) => reason);

    expect(isPermanentSpoolError(error)).toBe(true);
  });
});
