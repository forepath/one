// archiver ships ESM only; the download handlers module imports it (never executed here).
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { DocumentEventType, DocumentStatus } from '../../documents/constants/document.constants';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import { requiredScopesForSpoolJob, spoolJobVisibilityForScopes } from '../spool-job-scopes.util';
import { SpoolPermanentError } from '../spool-kind-handler.interface';
import { SpoolJobKind, SpoolJobStatus } from '../spooler.constants';

import { DocumentSendSpoolHandler } from './document-send.spool-handler';
import { SignedDocumentSpoolHandler } from './download.spool-handlers';

/** `document.send` of signed documents (final copy to the customer) and `print.signed_document`. */
describe('signed documents in the spooler', () => {
  const claimedAt = new Date('2026-12-19T09:00:00Z');
  const signed = (patch: Record<string, unknown> = {}) => ({
    id: 'doc-1',
    number: 'DOC-2026-00001',
    status: DocumentStatus.COMPLETED,
    customerUserId: 'cust-1',
    finalStorageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf',
    contentStorageKey: 't/DOC-2026-00001/DOC-2026-00001-content.pdf',
    completedAt: new Date('2026-12-18T12:00:00Z'),
    deliveredAt: claimedAt,
    language: 'de',
    ...patch,
  });
  const job = (payload: Record<string, unknown>): SpoolJobEntity =>
    ({
      id: 'job-1',
      kind: SpoolJobKind.DOCUMENT_SEND,
      status: SpoolJobStatus.PROCESSING,
      documentType: 'signed_document',
      documentId: 'doc-1',
      payload: {
        documentType: 'signed_document',
        claimedAt: claimedAt.toISOString(),
        adminUserId: 'admin-1',
        ...payload,
      },
    }) as unknown as SpoolJobEntity;
  const signedDocuments = { findById: jest.fn() };
  const documentNotifications = { deliverToCustomer: jest.fn() };
  const documentEvents = { append: jest.fn() };
  const fileStorage = { readFile: jest.fn(async () => Buffer.from('%PDF-signed')) };
  const postalLetterService = { dispatch: jest.fn(async () => ({ externalId: 'ext-1' })) };
  const postalLettersRepository = { findByDocumentClaim: jest.fn(async () => null) };
  const documentDelivery = {
    release: jest.fn(),
    claim: jest.fn(async () => true),
    assertChannelReady: jest.fn(),
    assertSignedDocumentSendable: jest.fn(() => 'cust-1'),
  };
  const auditLog = { log: jest.fn() };
  const preferredLetter = { sendIfPreferred: jest.fn() };
  const notifications = { publishDocument: jest.fn() };
  const none = {} as never;
  const handler = new DocumentSendSpoolHandler(
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    postalLetterService as never,
    postalLettersRepository as never,
    documentDelivery as never,
    auditLog as never,
    none,
    none,
    none,
    none,
    preferredLetter as never,
    notifications as never,
    notifications as never,
    notifications as never,
    notifications as never,
    signedDocuments as never,
    documentNotifications as never,
    documentEvents as never,
    fileStorage as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    signedDocuments.findById.mockResolvedValue(signed());
    documentNotifications.deliverToCustomer.mockResolvedValue(true);
  });

  it('emails the final copy to the customer, logs the delivery and offers the preferred letter', async () => {
    await expect(handler.run(job({ channel: 'email' }))).resolves.toEqual({});

    expect(documentNotifications.deliverToCustomer).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-1' }));
    expect(documentEvents.append).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: 'doc-1', type: DocumentEventType.DELIVERED, actorUserId: 'admin-1' }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.send' }));
    expect(notifications.publishDocument).toHaveBeenCalledWith(
      'document.delivered',
      expect.objectContaining({ id: 'doc-1' }),
      { channel: 'email' },
    );
    expect(preferredLetter.sendIfPreferred).toHaveBeenCalledWith(
      expect.objectContaining({ documentType: 'signed_document', documentNumber: 'DOC-2026-00001', userId: 'cust-1' }),
    );
  });

  it('posts the final PDF as a letter', async () => {
    await expect(handler.run(job({ channel: 'letter' }))).resolves.toEqual({ payload: { externalLetterId: 'ext-1' } });

    expect(fileStorage.readFile).toHaveBeenCalledWith('documentsSigned', 't/DOC-2026-00001/DOC-2026-00001-signed.pdf');
    expect(postalLetterService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: 'signed_document',
        documentNumber: 'DOC-2026-00001',
        userId: 'cust-1',
        pdfs: [Buffer.from('%PDF-signed')],
      }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'document.send_letter' }));
  });

  it('fails permanently when the claim moved on, no email was queued or the document is not completed', async () => {
    signedDocuments.findById.mockResolvedValue(signed({ deliveredAt: new Date('2026-12-19T10:00:00Z') }));
    await expect(handler.run(job({ channel: 'email' }))).rejects.toThrow(/no longer waiting/);

    signedDocuments.findById.mockResolvedValue(signed());
    documentNotifications.deliverToCustomer.mockResolvedValue(false);
    await expect(handler.run(job({ channel: 'email' }))).rejects.toBeInstanceOf(SpoolPermanentError);

    signedDocuments.findById.mockResolvedValue(signed({ status: DocumentStatus.VOIDED }));
    await expect(handler.run(job({ channel: 'email' }))).rejects.toBeInstanceOf(SpoolPermanentError);
  });

  it('claims the document again for a retry and releases it when abandoned', async () => {
    signedDocuments.findById.mockResolvedValue(signed({ deliveredAt: null }));

    const retried = await handler.prepareRetry(job({ channel: 'email' }));

    expect(documentDelivery.assertSignedDocumentSendable).toHaveBeenCalled();
    expect(documentDelivery.claim).toHaveBeenCalledWith('signed_document', 'doc-1', expect.any(Date), 'email');
    expect(retried['claimedAt']).not.toBe(claimedAt.toISOString());

    await handler.onAbandoned(job({ channel: 'email' }));
    expect(documentDelivery.release).toHaveBeenCalledWith('signed_document', 'doc-1', claimedAt);
  });

  it('needs documents:admin (and letters:admin for letters) for sends and printouts', () => {
    expect(
      requiredScopesForSpoolJob({ kind: SpoolJobKind.DOCUMENT_SEND, documentType: 'signed_document', payload: {} }),
    ).toEqual(['documents:admin']);
    expect(
      requiredScopesForSpoolJob({
        kind: SpoolJobKind.DOCUMENT_SEND,
        documentType: 'signed_document',
        payload: { channel: 'letter' },
      }),
    ).toEqual(['documents:admin', 'letters:admin']);
    expect(requiredScopesForSpoolJob({ kind: SpoolJobKind.SIGNED_DOCUMENT, documentType: null, payload: {} })).toEqual([
      'documents:admin',
    ]);

    const visibility = spoolJobVisibilityForScopes(['spooler:admin', 'documents:admin']);

    expect(visibility.kinds).toEqual([SpoolJobKind.SIGNED_DOCUMENT]);
    expect(visibility.sendDocumentTypes).toEqual(['signed_document']);
  });

  it('prints the final or the content PDF', async () => {
    const printout = new SignedDocumentSpoolHandler(fileStorage as never, signedDocuments as never);
    const printJob = (document: string) =>
      ({
        kind: SpoolJobKind.SIGNED_DOCUMENT,
        payload: { documentId: '9b2f8f4e-6a7c-4c1e-9a55-1f2d3c4b5a69', document },
      }) as never;

    await expect(printout.run(printJob('final'))).resolves.toEqual({
      output: {
        content: Buffer.from('%PDF-signed'),
        fileName: 'DOC-2026-00001-signed.pdf',
        contentType: 'application/pdf',
      },
    });
    await printout.run(printJob('content'));
    expect(fileStorage.readFile).toHaveBeenLastCalledWith(
      'documentsSigned',
      't/DOC-2026-00001/DOC-2026-00001-content.pdf',
    );

    signedDocuments.findById.mockResolvedValue(signed({ finalStorageKey: null }));
    await expect(printout.run(printJob('final'))).rejects.toBeInstanceOf(SpoolPermanentError);
  });
});
