import { BadRequestException, NotFoundException } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { OfferStatus } from '../constants/offer-status.constants';

import { OfferInvoiceReleaseService } from './offer-invoice-release.service';

describe('OfferInvoiceReleaseService', () => {
  const now = new Date('2026-12-16T10:00:00.000Z');
  const held = (patch: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    userId: 'user-1',
    offerId: 'offer-1',
    status: InvoiceStatus.DRAFT,
    currency: 'EUR',
    totalGross: 119,
    scheduledIssueAt: new Date('2026-12-15T00:00:00.000Z'),
    ...patch,
  });
  const offer = {
    id: 'offer-1',
    userId: 'user-1',
    offerNumber: 'OFF-1',
    status: OfferStatus.ACCEPTED,
    paymentDueDays: 30,
    deliveryTermsCode: null,
    deliveryTermsPlace: null,
    deliveryTermsText: null,
  };
  const invoicesRepository = {
    findById: jest.fn(),
    findByIdOrThrow: jest.fn(),
    findDueHeldOfferDraftIds: jest.fn(),
    findHeldDraftsByOfferId: jest.fn(),
    setHeldDraftScheduledIssueAt: jest.fn(),
  };
  const offersRepository = { findByIdOrThrow: jest.fn() };
  const invoiceIssuanceService = { issueDraft: jest.fn() };
  const notifications = { publishOfferInvoiceReleased: jest.fn(), publishOfferInvoiceHeld: jest.fn() };
  const auditLog = { log: jest.fn() };
  const service = new OfferInvoiceReleaseService(
    invoicesRepository as never,
    offersRepository as never,
    invoiceIssuanceService as never,
    notifications as never,
    auditLog as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    invoicesRepository.findById.mockResolvedValue(held());
    offersRepository.findByIdOrThrow.mockResolvedValue(offer);
    invoiceIssuanceService.issueDraft.mockResolvedValue({
      ...held(),
      status: InvoiceStatus.ISSUED,
      invoiceNumber: 'INV-1',
      issuedAt: now,
    });
    invoicesRepository.setHeldDraftScheduledIssueAt.mockResolvedValue(true);
  });

  it('issues a held draft with the frozen offer terms and reports the release', async () => {
    const issued = await service.release('inv-1', { releasedBy: 'admin', adminUserId: 'admin-1' });

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('inv-1', {
      terms: expect.objectContaining({ paymentDueDays: 30 }),
      skipNotification: false,
    });
    expect(issued.invoiceNumber).toBe('INV-1');
    expect(notifications.publishOfferInvoiceReleased).toHaveBeenCalledWith(offer, issued, 'admin');
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'offer.invoice.released',
        offerId: 'offer-1',
        invoiceId: 'inv-1',
        context: expect.objectContaining({ adminUserId: 'admin-1', releasedBy: 'admin', notifyCustomer: true }),
      }),
    );
  });

  it('issues without the email when asked', async () => {
    await service.release('inv-1', { releasedBy: 'admin', notifyCustomer: false });

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({ skipNotification: true }),
    );
  });

  it('only releases held drafts of accepted offers (and of the given offer)', async () => {
    invoicesRepository.findById.mockResolvedValueOnce(held({ offerId: null }));
    await expect(service.release('inv-1', { releasedBy: 'admin' })).rejects.toBeInstanceOf(NotFoundException);

    invoicesRepository.findById.mockResolvedValueOnce(null);
    await expect(service.release('inv-1', { releasedBy: 'admin' })).rejects.toBeInstanceOf(NotFoundException);

    await expect(service.release('inv-1', { releasedBy: 'admin', offerId: 'offer-2' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    invoicesRepository.findById.mockResolvedValueOnce(held({ status: InvoiceStatus.ISSUED }));
    await expect(service.release('inv-1', { releasedBy: 'admin' })).rejects.toThrow('issued already');

    offersRepository.findByIdOrThrow.mockResolvedValueOnce({ ...offer, status: OfferStatus.REVOKED });
    await expect(service.release('inv-1', { releasedBy: 'admin' })).rejects.toBeInstanceOf(BadRequestException);

    expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
  });

  it('turns a lost release race into a 400 instead of a server error', async () => {
    invoiceIssuanceService.issueDraft.mockRejectedValueOnce(new Error('Invoice inv-1 is not a draft'));
    invoicesRepository.findById
      .mockResolvedValueOnce(held())
      .mockResolvedValueOnce(held({ status: InvoiceStatus.ISSUED }));

    await expect(service.release('inv-1', { releasedBy: 'admin' })).rejects.toThrow('issued already');
    expect(notifications.publishOfferInvoiceReleased).not.toHaveBeenCalled();
  });

  it('releases due drafts from the job and skips drafts issued or moved meanwhile', async () => {
    await expect(service.releaseIfDue('inv-1', now)).resolves.toBe(true);
    expect(notifications.publishOfferInvoiceReleased).toHaveBeenCalledWith(offer, expect.anything(), 'schedule');

    invoicesRepository.findById.mockResolvedValueOnce(held({ scheduledIssueAt: new Date('2027-01-01T00:00:00Z') }));
    await expect(service.releaseIfDue('inv-1', now)).resolves.toBe(false);

    invoicesRepository.findById.mockResolvedValueOnce(held({ scheduledIssueAt: null }));
    await expect(service.releaseIfDue('inv-1', now)).resolves.toBe(false);

    invoicesRepository.findById.mockResolvedValueOnce(held({ status: InvoiceStatus.ISSUED }));
    await expect(service.releaseIfDue('inv-1', now)).resolves.toBe(false);

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledTimes(1);
  });

  it('moves the release date with a conditional update (a running release wins)', async () => {
    const next = new Date('2027-01-10T00:00:00.000Z');

    invoicesRepository.findByIdOrThrow.mockResolvedValue(held({ scheduledIssueAt: next }));

    await service.reschedule('offer-1', 'inv-1', next, 'admin-1');

    expect(invoicesRepository.setHeldDraftScheduledIssueAt).toHaveBeenCalledWith('inv-1', next);
    expect(notifications.publishOfferInvoiceHeld).toHaveBeenCalledWith(
      offer,
      expect.objectContaining({ scheduledIssueAt: next }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'offer.invoice.rescheduled',
        context: expect.objectContaining({ scheduledIssueAt: next.toISOString(), adminUserId: 'admin-1' }),
      }),
    );

    invoicesRepository.setHeldDraftScheduledIssueAt.mockResolvedValueOnce(false);
    await expect(service.reschedule('offer-1', 'inv-1', null)).rejects.toThrow('issued already');

    await expect(service.reschedule('offer-2', 'inv-1', null)).rejects.toBeInstanceOf(NotFoundException);
  });
});
