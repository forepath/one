import { BadRequestException } from '@nestjs/common';

import { DeliverableDocumentType } from '../../constants/document-delivery.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferEntity } from '../entities/offer.entity';

import { OfferConfirmationService } from './offer-confirmation.service';
import { OfferInvoicingConfigService } from './offer-invoicing-config.service';

describe('OfferConfirmationService', () => {
  const acceptedAt = new Date('2026-12-16T09:30:00.000Z');
  const standardLine = { id: 'l1', lineType: OfferLineType.STANDARD, position: 0 };
  const planLine = { id: 'l2', lineType: OfferLineType.PLAN_TEMPLATE, position: 1 };
  const projectLine = { id: 'l3', lineType: OfferLineType.PROJECT_TEMPLATE, position: 2 };
  let stored: OfferEntity;
  const offersRepository = {
    findByIdOrThrow: jest.fn(async () => stored),
    update: jest.fn(async (_id: string, patch: Partial<OfferEntity>) => {
      stored = { ...stored, ...patch } as OfferEntity;

      return stored;
    }),
    claimConfirmationSent: jest.fn(),
    releaseConfirmationSent: jest.fn(),
  };
  const offerLineItemsRepository = { findByOfferId: jest.fn() };
  const customerProfilesService = { findByUserId: jest.fn() };
  const billingIssuerConfig = { assertConfigured: jest.fn(), getConfig: jest.fn(() => ({ name: 'Issuer' })) };
  const offerPdfService = { generateAndStore: jest.fn(), readPdf: jest.fn() };
  const billingEmailPublisher = { publishOfferAcceptedConfirmation: jest.fn() };
  const notifications = { publishOfferConfirmationSent: jest.fn() };
  const auditLog = { log: jest.fn() };
  const preferredLetter = { sendIfPreferred: jest.fn() };
  const service = new OfferConfirmationService(
    offersRepository as never,
    offerLineItemsRepository as never,
    customerProfilesService as never,
    billingIssuerConfig as never,
    offerPdfService as never,
    new OfferInvoicingConfigService(),
    billingEmailPublisher as never,
    notifications as never,
    auditLog as never,
    preferredLetter as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BILLING_SKIP_FILE_CACHE;
    stored = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-2026-00001',
      status: OfferStatus.ACCEPTED,
      acceptedAt,
      acceptedByAdmin: false,
      billToOpenPositions: false,
      invoicingMode: 'delayed',
      invoiceDelayDays: 10,
      archivedAt: new Date('2026-12-01T00:00:00.000Z'),
      createdAt: new Date('2026-11-30T00:00:00.000Z'),
      confirmationSentAt: null,
    } as unknown as OfferEntity;
    customerProfilesService.findByUserId.mockResolvedValue({ userId: 'user-1' });
    offerLineItemsRepository.findByOfferId.mockResolvedValue([standardLine]);
    offerPdfService.generateAndStore.mockResolvedValue('user-1/offer-1-confirmation.pdf');
    offersRepository.claimConfirmationSent.mockResolvedValue(true);
    billingEmailPublisher.publishOfferAcceptedConfirmation.mockResolvedValue(true);
  });

  it('generates the confirmation ({offerNumber}-OC, dated at acceptance) and emails it with the PDF', async () => {
    const result = await service.issueOnAcceptance('offer-1', { notifyCustomer: true });

    expect(offerPdfService.generateAndStore).toHaveBeenCalledWith(
      expect.objectContaining({ confirmationNumber: 'OFF-2026-00001-OC' }),
      [standardLine],
      { name: 'Issuer' },
      { userId: 'user-1' },
      expect.objectContaining({
        storageKey: 'user-1/offer-1-confirmation.pdf',
        presentation: expect.objectContaining({
          documentTitle: 'Order confirmation',
          documentNumber: 'OFF-2026-00001-OC',
          issueDate: acceptedAt,
        }),
        documentOptions: expect.objectContaining({
          typeCode: '325',
          documentId: 'OFF-2026-00001-OC',
          issueDate: acceptedAt,
        }),
      }),
    );
    expect(offersRepository.update).toHaveBeenCalledWith('offer-1', {
      confirmationNumber: 'OFF-2026-00001-OC',
      confirmationPdfStorageKey: 'user-1/offer-1-confirmation.pdf',
    });
    expect(offersRepository.claimConfirmationSent).toHaveBeenCalledWith('offer-1', expect.any(Date), 'email');
    expect(billingEmailPublisher.publishOfferAcceptedConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({ confirmationNumber: 'OFF-2026-00001-OC' }),
      'user-1/offer-1-confirmation.pdf',
    );
    expect(notifications.publishOfferConfirmationSent).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'offer-1' }),
      expect.objectContaining({ channel: 'email' }),
    );
    expect(preferredLetter.sendIfPreferred).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: DeliverableDocumentType.ORDER_CONFIRMATION,
        documentId: 'offer-1',
        documentNumber: 'OFF-2026-00001-OC',
      }),
    );
    expect(result.confirmationNumber).toBe('OFF-2026-00001-OC');
  });

  it('archives the confirmation without sending it when notification is suppressed', async () => {
    await service.issueOnAcceptance('offer-1', { notifyCustomer: false, adminUserId: 'admin-1' });

    expect(offerPdfService.generateAndStore).toHaveBeenCalled();
    expect(offersRepository.claimConfirmationSent).not.toHaveBeenCalled();
    expect(billingEmailPublisher.publishOfferAcceptedConfirmation).not.toHaveBeenCalled();
    expect(preferredLetter.sendIfPreferred).not.toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'offer.confirmation.generated',
        context: expect.objectContaining({ adminUserId: 'admin-1', notifyCustomer: false, stored: true }),
      }),
    );
  });

  it('releases the claim when the customer has no billing email (it stays sendable)', async () => {
    billingEmailPublisher.publishOfferAcceptedConfirmation.mockResolvedValue(false);

    await service.issueOnAcceptance('offer-1', { notifyCustomer: true });

    expect(offersRepository.releaseConfirmationSent).toHaveBeenCalledWith('offer-1', expect.any(Date));
    expect(notifications.publishOfferConfirmationSent).not.toHaveBeenCalled();
    // Like invoices: customers who prefer letters still get it posted (the letter does not mark it as sent).
    expect(preferredLetter.sendIfPreferred).toHaveBeenCalledWith(
      expect.objectContaining({ documentType: DeliverableDocumentType.ORDER_CONFIRMATION, documentId: 'offer-1' }),
    );
  });

  it('keeps the confirmation sendable when the email cannot be queued', async () => {
    billingEmailPublisher.publishOfferAcceptedConfirmation.mockRejectedValue(new Error('queue down'));

    await expect(service.issueOnAcceptance('offer-1', { notifyCustomer: true })).resolves.toBeDefined();
    expect(offersRepository.releaseConfirmationSent).toHaveBeenCalledWith('offer-1', expect.any(Date));
    expect(notifications.publishOfferConfirmationSent).not.toHaveBeenCalled();
    expect(preferredLetter.sendIfPreferred).toHaveBeenCalled();
  });

  it('never fails the acceptance: a PDF error is logged and the email goes out without the attachment', async () => {
    offerPdfService.generateAndStore.mockRejectedValue(new Error('renderer down'));

    await expect(service.issueOnAcceptance('offer-1', { notifyCustomer: true })).resolves.toBeDefined();

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'offer.confirmation.failed', level: 'error' }),
    );
    expect(offersRepository.update).toHaveBeenCalledWith('offer-1', { confirmationNumber: 'OFF-2026-00001-OC' });
    expect(billingEmailPublisher.publishOfferAcceptedConfirmation).toHaveBeenCalledWith(expect.anything(), null);
    // The letter job renders the missing PDF.
    expect(preferredLetter.sendIfPreferred).toHaveBeenCalled();
  });

  it('prints how each kind of position is billed', () => {
    expect(service.buildContext(stored, [standardLine] as never)).toEqual({
      recordedByAdmin: false,
      invoicing: { mode: 'delayed', delayDays: 10 },
      billedToOpenPositions: false,
      hasSubscriptions: false,
      hasProjects: false,
    });

    const withOpenPositions = { ...stored, billToOpenPositions: true, acceptedByAdmin: true } as OfferEntity;

    expect(service.buildContext(withOpenPositions, [standardLine, planLine, projectLine] as never)).toEqual({
      recordedByAdmin: true,
      invoicing: null,
      billedToOpenPositions: true,
      hasSubscriptions: true,
      hasProjects: true,
    });
    // Only plan lines: nothing is invoiced on acceptance.
    expect(service.buildContext(stored, [planLine] as never).invoicing).toBeNull();
  });

  it('serves the stored confirmation and renders it again when it is missing', async () => {
    stored = { ...stored, confirmationNumber: 'OFF-2026-00001-OC', confirmationPdfStorageKey: 'stored.pdf' } as never;
    offerPdfService.readPdf.mockResolvedValue(Buffer.from('%PDF'));

    await expect(service.getPdfBuffer(stored)).resolves.toEqual({
      buffer: Buffer.from('%PDF'),
      filename: 'OFF-2026-00001-OC.pdf',
    });
    expect(offerPdfService.generateAndStore).not.toHaveBeenCalled();

    offerPdfService.readPdf.mockRejectedValueOnce(new Error('ENOENT')).mockResolvedValue(Buffer.from('%PDF-new'));

    await expect(service.getStoredPdfKey(stored)).resolves.toBe('user-1/offer-1-confirmation.pdf');
    expect(offersRepository.update).toHaveBeenCalledWith('offer-1', {
      confirmationNumber: 'OFF-2026-00001-OC',
      confirmationPdfStorageKey: 'user-1/offer-1-confirmation.pdf',
    });
  });

  it('has no confirmation for offers that are not accepted', async () => {
    for (const status of [OfferStatus.DRAFT, OfferStatus.ARCHIVED, OfferStatus.DECLINED, OfferStatus.REVOKED]) {
      await expect(service.getStoredPdfKey({ ...stored, status } as OfferEntity)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }

    expect(() => service.assertConfirmationSendable({ ...stored, status: OfferStatus.ARCHIVED } as never)).toThrow(
      BadRequestException,
    );
    expect(() => service.assertConfirmationSendable({ ...stored, confirmationSentAt: new Date() } as never)).toThrow(
      'Order confirmation has already been sent',
    );
    expect(() => service.assertConfirmationSendable(stored)).not.toThrow();
  });
});
