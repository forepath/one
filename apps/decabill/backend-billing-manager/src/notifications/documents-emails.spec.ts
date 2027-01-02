import { DocumentsEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

describe('DocumentsEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new DocumentsEmailsService(
    createEmails(emailDispatcher as never, customerProfilesRepository as never, usersRepository as never),
  );
  const profile = {
    email: 'billing@example.com',
    firstName: 'Ada',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailDispatcher.publish.mockResolvedValue(undefined);
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
  });

  describe('documents and signatures', () => {
    const document = {
      id: 'doc-1',
      number: 'DOC-2026-00001',
      title: 'NDA',
      language: 'de',
      message: ' Bitte bis Freitag. ',
      expiresAt: new Date('2027-01-15T00:00:00Z'),
    };

    it('routes customer signature requests via the documents group, in the document language', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        ...profile,
        notificationRouting: { documents: { email: 'legal@example.com', cc: ['ceo@example.com'] } },
      });

      await expect(
        publisher.publishDocumentSignatureRequest({
          document,
          party: { id: 'p-1', kind: 'customer', userId: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' },
          signingUrl: 'https://console/documents/doc-1/sign',
          personalLink: false,
          senderName: 'Acme GmbH',
        }),
      ).resolves.toBe(true);

      expect(emailDispatcher.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'document.signature_requested',
          to: 'legal@example.com',
          cc: ['ceo@example.com'],
          templateKey: 'document-signature-requested',
          language: 'de',
          correlationId: 'p-1',
          templateContext: expect.objectContaining({
            recipientName: 'Ada',
            documentNumber: 'DOC-2026-00001',
            documentTitle: 'NDA',
            senderName: 'Acme GmbH',
            message: 'Bitte bis Freitag.',
            expiresAtLabel: expect.any(String),
          }),
        }),
      );
    });

    it('sends customer emails to the party email without a documents route', async () => {
      await publisher.publishDocumentSignatureRequest({
        document,
        party: { id: 'p-1', kind: 'customer', userId: 'user-1', name: 'Ada', email: 'ada@example.com' },
        signingUrl: 'u',
        personalLink: false,
        reminder: true,
        senderName: 'Acme',
      });

      expect(emailDispatcher.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'document.signature_reminder',
          to: 'ada@example.com',
          templateKey: 'document-signature-reminder',
        }),
      );
    });

    it('never routes employees, external signers or signing codes', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        ...profile,
        notificationRouting: { documents: { email: 'legal@example.com', cc: [] } },
      });

      await publisher.publishDocumentSignatureRequest({
        document,
        party: { id: 'p-2', kind: 'external', name: 'Eve Extern', email: 'eve@example.org' },
        signingUrl: 'https://console/sign/tok',
        personalLink: true,
        senderName: 'Acme',
      });
      await publisher.publishDocumentSigningCode({
        document,
        party: { id: 'p-3', kind: 'customer', userId: 'user-1', name: 'Ada', email: 'ada@example.com' },
        code: '123456',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      });

      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          to: 'eve@example.org',
          templateContext: expect.objectContaining({ recipientName: 'Eve Extern', personalLink: true }),
        }),
      );
      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          eventType: 'document.signing_code',
          to: 'ada@example.com',
          templateKey: 'document-signing-code',
          templateContext: expect.objectContaining({ code: '123456', minutes: 15 }),
        }),
      );
      expect(emailDispatcher.publish.mock.calls[1][0].cc).toBeUndefined();
    });

    it('attaches the final PDF to the completion email and sends closing notices', async () => {
      await publisher.publishDocumentCompleted({
        document,
        party: { id: 'p-2', kind: 'employee', userId: 'emp-1', name: 'Erik Employee', email: 'erik@acme.test' },
        pdfStorageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf',
        documentIdShort: 'a1b2c3d',
        verifyUrl: 'https://console/verify?documentId=a1b2c3d',
      });
      await publisher.publishDocumentClosed('voided', {
        document,
        party: { id: 'p-2', kind: 'external', name: '', email: 'x@example.org' },
        reason: 'Wrong version',
      });

      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          eventType: 'document.completed',
          to: 'erik@acme.test',
          attachments: [
            { storageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf', filename: 'DOC-2026-00001-signed.pdf' },
          ],
          templateContext: expect.objectContaining({ documentId: 'a1b2c3d' }),
        }),
      );
      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          eventType: 'document.voided',
          templateKey: 'document-voided',
          templateContext: expect.objectContaining({ reason: 'Wrong version', greetingFallback: true }),
        }),
      );
    });

    it('skips parties without an address', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue(null);

      await expect(
        publisher.publishDocumentClosed('expired', {
          document,
          party: { id: 'p', kind: 'customer', userId: 'user-1', name: 'A', email: '' },
        }),
      ).resolves.toBe(false);
      await expect(
        publisher.publishDocumentSigningCode({
          document,
          party: { id: 'p', kind: 'external', email: '' },
          code: '1',
          expiresAt: new Date(),
        }),
      ).resolves.toBe(false);
      expect(emailDispatcher.publish).not.toHaveBeenCalled();
    });
  });
});
