import { BadRequestException } from '@nestjs/common';

import { DeliverableDocumentType, DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';

import { DocumentDeliveryService } from './document-delivery.service';
import { SpoolJobKind } from './spooler.constants';

describe('DocumentDeliveryService', () => {
  const invoice = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-2026-00001',
    status: InvoiceStatus.ISSUED,
    sentAt: null,
  };
  const spooler = { create: jest.fn() };
  const invoicesRepository = {
    findByIdOrThrow: jest.fn(async () => invoice),
    claimDelivery: jest.fn(),
    releaseDelivery: jest.fn(),
  };
  const offersRepository = {
    findByIdOrThrow: jest.fn(async () => ({ id: 'offer-1', userId: 'user-1', offerNumber: 'OFF-1' })),
    claimSent: jest.fn(),
    releaseSent: jest.fn(),
    claimConfirmationSent: jest.fn(),
    releaseConfirmationSent: jest.fn(),
  };
  const invoiceService = { assertInvoiceSendable: jest.fn(), assertCreditNoteSendable: jest.fn() };
  const offerArchiveService = { assertOfferSendable: jest.fn() };
  const billingEmailPublisher = { hasRecipient: jest.fn() };
  const postalLetterService = { prepare: jest.fn() };
  const dunningNoticesRepository = { findById: jest.fn(), claimDelivery: jest.fn(), releaseDelivery: jest.fn() };
  const offerConfirmationService = { assertConfirmationSendable: jest.fn() };
  const service = new DocumentDeliveryService(
    spooler as never,
    invoicesRepository as never,
    offersRepository as never,
    invoiceService as never,
    offerArchiveService as never,
    billingEmailPublisher as never,
    postalLetterService as never,
    dunningNoticesRepository as never,
    offerConfirmationService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    billingEmailPublisher.hasRecipient.mockResolvedValue(true);
    invoicesRepository.claimDelivery.mockResolvedValue(true);
    offersRepository.claimSent.mockResolvedValue(true);
    spooler.create.mockResolvedValue({ id: 'job-1' });
  });

  describe('signed documents', () => {
    const signedDocuments = { findById: jest.fn(), claimDelivery: jest.fn(), releaseDelivery: jest.fn() };
    const withDocuments = new DocumentDeliveryService(
      spooler as never,
      invoicesRepository as never,
      offersRepository as never,
      invoiceService as never,
      offerArchiveService as never,
      billingEmailPublisher as never,
      postalLetterService as never,
      dunningNoticesRepository as never,
      offerConfirmationService as never,
      signedDocuments as never,
    );
    const completed = {
      id: 'doc-1',
      number: 'DOC-2026-00001',
      status: 'completed',
      finalStorageKey: 'final.pdf',
      customerUserId: 'cust-1',
      deliveredAt: null,
    };

    it('claims a completed document for its customer and spools the send', async () => {
      signedDocuments.findById.mockResolvedValue(completed);
      signedDocuments.claimDelivery.mockResolvedValue(true);

      const { job } = await withDocuments.spoolSignedDocument('doc-1', DocumentDeliveryChannel.LETTER, 'admin-1');

      expect(postalLetterService.prepare).toHaveBeenCalledWith('cust-1');
      expect(signedDocuments.claimDelivery).toHaveBeenCalledWith('doc-1', expect.any(Date), 'letter');
      expect(spooler.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: SpoolJobKind.DOCUMENT_SEND,
          documentType: DeliverableDocumentType.SIGNED_DOCUMENT,
          documentId: 'doc-1',
          title: 'Signed document DOC-2026-00001 by letter',
        }),
      );
      expect(job).toEqual({ id: 'job-1' });
    });

    it.each([
      [{ status: 'in_progress' }, 'Only completed documents can be sent'],
      [{ deliveredAt: new Date() }, 'Signed document has already been sent'],
      [{ customerUserId: null }, 'The document has no customer to send it to'],
    ])('refuses documents that cannot be sent (%o)', async (patch, message) => {
      signedDocuments.findById.mockResolvedValue({ ...completed, ...patch });

      await expect(withDocuments.spoolSignedDocument('doc-1', DocumentDeliveryChannel.EMAIL)).rejects.toThrow(message);
      expect(signedDocuments.claimDelivery).not.toHaveBeenCalled();
    });

    it('claims and releases signed documents through the document claims', async () => {
      signedDocuments.claimDelivery.mockResolvedValue(true);
      signedDocuments.releaseDelivery.mockResolvedValue(true);
      const at = new Date();

      await expect(
        withDocuments.claim(DeliverableDocumentType.SIGNED_DOCUMENT, 'doc-1', at, DocumentDeliveryChannel.EMAIL),
      ).resolves.toBe(true);
      await expect(withDocuments.release(DeliverableDocumentType.SIGNED_DOCUMENT, 'doc-1', at)).resolves.toBe(true);
      expect(signedDocuments.releaseDelivery).toHaveBeenCalledWith('doc-1', at);
    });
  });

  it('claims the invoice for email and spools the send', async () => {
    const { job } = await service.spoolInvoice('inv-1', DocumentDeliveryChannel.EMAIL, 'admin-1');

    expect(invoiceService.assertInvoiceSendable).toHaveBeenCalledWith(invoice);
    expect(invoicesRepository.claimDelivery).toHaveBeenCalledWith('inv-1', 'sentAt', expect.any(Date), 'email');
    expect(spooler.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: SpoolJobKind.DOCUMENT_SEND,
        outputTarget: 'email',
        title: 'Invoice INV-2026-00001 by email',
        documentType: 'invoice',
        documentId: 'inv-1',
        payload: expect.objectContaining({ documentType: 'invoice', channel: 'email', adminUserId: 'admin-1' }),
      }),
    );
    expect(job).toEqual({ id: 'job-1' });
  });

  it('checks the channel before claiming: no email address / no postal setup sends nothing', async () => {
    billingEmailPublisher.hasRecipient.mockResolvedValueOnce(false);
    await expect(service.spoolInvoice('inv-1', DocumentDeliveryChannel.EMAIL)).rejects.toThrow(/no billing email/);

    postalLetterService.prepare.mockRejectedValueOnce(new BadRequestException('Postal delivery is not configured'));
    await expect(service.spoolInvoice('inv-1', DocumentDeliveryChannel.LETTER)).rejects.toThrow(/not configured/);

    expect(invoicesRepository.claimDelivery).not.toHaveBeenCalled();
    expect(spooler.create).not.toHaveBeenCalled();
  });

  it('refuses a second send when the claim is lost', async () => {
    invoicesRepository.claimDelivery.mockResolvedValueOnce(false);

    await expect(service.spoolInvoice('inv-1', DocumentDeliveryChannel.LETTER)).rejects.toThrow(/already been sent/);
    expect(spooler.create).not.toHaveBeenCalled();
  });

  it('releases the claim when the job cannot be created', async () => {
    spooler.create.mockRejectedValueOnce(new Error('db down'));

    await expect(service.spoolCreditNote('inv-1', DocumentDeliveryChannel.LETTER)).rejects.toThrow('db down');
    expect(invoicesRepository.releaseDelivery).toHaveBeenCalledWith('inv-1', 'voidDocumentSentAt', expect.any(Date));
  });

  it('spools credit notes and offers as letters', async () => {
    await service.spoolCreditNote('inv-1', DocumentDeliveryChannel.LETTER);
    expect(spooler.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ outputTarget: 'postal', title: 'Credit note INV-2026-00001-CN by letter' }),
    );

    await service.spoolOffer('offer-1', DocumentDeliveryChannel.LETTER);
    expect(offerArchiveService.assertOfferSendable).toHaveBeenCalled();
    expect(offersRepository.claimSent).toHaveBeenCalledWith('offer-1', expect.any(Date), 'letter');
    expect(postalLetterService.prepare).toHaveBeenCalledWith('user-1');
  });

  it('claims and releases per document type', async () => {
    const at = new Date();

    await service.claim(DeliverableDocumentType.OFFER, 'offer-1', at, DocumentDeliveryChannel.EMAIL);
    await service.release(DeliverableDocumentType.OFFER, 'offer-1', at);
    await service.release(DeliverableDocumentType.INVOICE, 'inv-1', at);

    expect(offersRepository.claimSent).toHaveBeenCalledWith('offer-1', at, 'email');
    expect(offersRepository.releaseSent).toHaveBeenCalledWith('offer-1', at);
    expect(invoicesRepository.releaseDelivery).toHaveBeenCalledWith('inv-1', 'sentAt', at);
  });

  it('spools the order confirmation on its own claim (number derived from the offer)', async () => {
    offersRepository.claimConfirmationSent.mockResolvedValueOnce(true);

    await service.spoolOrderConfirmation('offer-1', DocumentDeliveryChannel.EMAIL, 'admin-1');

    expect(offerConfirmationService.assertConfirmationSendable).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'offer-1' }),
    );
    expect(offersRepository.claimConfirmationSent).toHaveBeenCalledWith('offer-1', expect.any(Date), 'email');
    expect(offersRepository.claimSent).not.toHaveBeenCalled();
    expect(spooler.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Order confirmation OFF-1-OC by email',
        documentType: 'order_confirmation',
        documentId: 'offer-1',
      }),
    );
  });

  it('refuses an order confirmation that is not sendable before claiming', async () => {
    offerConfirmationService.assertConfirmationSendable.mockImplementationOnce(() => {
      throw new BadRequestException('Order confirmation has already been sent');
    });

    await expect(service.spoolOrderConfirmation('offer-1', DocumentDeliveryChannel.LETTER)).rejects.toThrow(
      /already been sent/,
    );
    expect(offersRepository.claimConfirmationSent).not.toHaveBeenCalled();
    expect(spooler.create).not.toHaveBeenCalled();
  });

  it('claims and releases the order confirmation separately from the offer', async () => {
    const at = new Date();

    await service.claim(DeliverableDocumentType.ORDER_CONFIRMATION, 'offer-1', at, DocumentDeliveryChannel.LETTER);
    await service.release(DeliverableDocumentType.ORDER_CONFIRMATION, 'offer-1', at);

    expect(offersRepository.claimConfirmationSent).toHaveBeenCalledWith('offer-1', at, 'letter');
    expect(offersRepository.releaseConfirmationSent).toHaveBeenCalledWith('offer-1', at);
    expect(offersRepository.releaseSent).not.toHaveBeenCalled();
  });
});
