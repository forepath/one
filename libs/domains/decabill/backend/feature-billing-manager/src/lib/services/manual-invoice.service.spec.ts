import { DeliveryTermsCode } from '@decabill/documents-api';
import { TaxCategory } from '@decabill/tax-currency-api';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import { DocumentTermsStub } from '../testing/document-terms.testing';

import { ManualInvoiceService } from './manual-invoice.service';

describe('ManualInvoiceService', () => {
  const invoicesRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const invoiceLineItemsRepository = {
    deleteByInvoiceId: jest.fn(),
    createMany: jest.fn(),
    findByInvoiceId: jest.fn().mockResolvedValue([]),
  };
  const subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const invoiceService = { createDraft: jest.fn(), getDetailById: jest.fn() };
  const invoiceIssuanceService = { issueDraft: jest.fn() };
  const taxCalculationService = {
    computeLines: jest.fn().mockReturnValue({
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      lines: [
        {
          description: 'Item',
          quantity: 1,
          unitPriceNet: 100,
          taxCategory: TaxCategory.STANDARD,
          taxRate: 0.19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
        },
      ],
    }),
  };
  const customerProfilesService = {
    findByUserId: jest.fn(),
    isProfileComplete: jest.fn(),
  };
  const auditLog = { log: jest.fn() };
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        invoiceNote: '',
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
      buyerVatId: null,
      buyerCountry: 'DE',
      buyerCustomerType: 'consumer',
      issuerCountry: 'DE',
    }),
  };
  const service = new ManualInvoiceService(
    invoicesRepository as never,
    invoiceLineItemsRepository as never,
    subscriptionsRepository as never,
    usersRepository as never,
    invoiceService as never,
    invoiceIssuanceService as never,
    taxCalculationService as never,
    customerProfilesService as never,
    auditLog as never,
    invoiceTaxContextService as never,
    { findByIds: jest.fn().mockResolvedValue([]) } as never,
    new DocumentTermsStub(),
  );
  const draftInvoice = {
    id: 'inv-1',
    userId: 'user-1',
    status: InvoiceStatus.DRAFT,
    subscriptionId: undefined,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    invoiceService.createDraft.mockResolvedValue(draftInvoice);
    invoiceService.getDetailById.mockResolvedValue({
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.DRAFT,
      lineItems: [],
      taxBreakdown: [],
    });
    invoiceTaxContextService.resolveForUser.mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        invoiceNote: '',
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
      buyerVatId: null,
      buyerCountry: 'DE',
      buyerCustomerType: 'consumer',
      issuerCountry: 'DE',
    });
    taxCalculationService.computeLines.mockReturnValue({
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      lines: [
        {
          description: 'Item',
          quantity: 1,
          unitPriceNet: 100,
          taxCategory: TaxCategory.STANDARD,
          taxRate: 0.19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
        },
      ],
    });
  });

  it('createDraft validates user exists', async () => {
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await expect(
      service.createDraft(
        {
          userId: 'user-1',
          lineItems: [{ description: 'Test', quantity: 1, unitPriceNet: 10 }],
        },
        'admin-1',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('createDraft validates subscription ownership', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'other-user' });

    await expect(
      service.createDraft(
        {
          userId: 'user-1',
          subscriptionId: 'sub-1',
          lineItems: [{ description: 'Test', quantity: 1, unitPriceNet: 10 }],
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('updateDraft rejects non-draft invoices', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue({ ...draftInvoice, status: InvoiceStatus.ISSUED });

    await expect(
      service.updateDraft('inv-1', { lineItems: [{ description: 'Test', quantity: 1, unitPriceNet: 10 }] }, 'admin-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('issueDraft requires complete customer profile', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    customerProfilesService.findByUserId.mockResolvedValue(null);
    customerProfilesService.isProfileComplete.mockReturnValue(false);

    await expect(service.issueDraft('inv-1', 'admin-1')).rejects.toThrow(BadRequestException);
  });

  it('deleteDraft removes draft invoice', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);

    await service.deleteDraft('inv-1', 'admin-1');

    expect(invoiceLineItemsRepository.deleteByInvoiceId).toHaveBeenCalledWith('inv-1');
    expect(invoicesRepository.delete).toHaveBeenCalledWith('inv-1');
  });

  it('createDraft creates manual invoice and returns detail', async () => {
    const result = await service.createDraft(
      {
        userId: 'user-1',
        lineItems: [{ description: 'Consulting', quantity: 1, unitPriceNet: 100 }],
      },
      'admin-1',
    );

    expect(result.id).toBe('inv-1');
    expect(invoiceService.createDraft).toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'invoice.manual_create' }));
  });

  it('createDraft forwards reduced tax category on line items', async () => {
    await service.createDraft(
      {
        userId: 'user-1',
        lineItems: [{ description: 'Books', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.REDUCED }],
      },
      'admin-1',
    );

    expect(invoiceService.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        lineInputs: [expect.objectContaining({ taxCategory: TaxCategory.REDUCED })],
      }),
    );
  });

  it('createDraft forwards the document note', async () => {
    await service.createDraft(
      {
        userId: 'user-1',
        lineItems: [{ description: 'Consulting', quantity: 1, unitPriceNet: 100 }],
        note: 'Phase 1',
      },
      'admin-1',
    );

    expect(invoiceService.createDraft).toHaveBeenCalledWith(expect.objectContaining({ note: 'Phase 1' }));
  });

  it('updateDraft keeps the note when omitted and normalizes or clears it when given', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    invoicesRepository.update.mockResolvedValue(draftInvoice);
    const lineItems = [{ description: 'Updated', quantity: 1, unitPriceNet: 100 }];

    await service.updateDraft('inv-1', { lineItems }, 'admin-1');
    expect(invoicesRepository.update.mock.calls[0]?.[1]).not.toHaveProperty('note');

    await service.updateDraft('inv-1', { lineItems, note: '  Line one \r\n\u0007Line two  ' }, 'admin-1');
    expect(invoicesRepository.update.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({ note: 'Line one\nLine two' }),
    );

    await service.updateDraft('inv-1', { lineItems, note: null }, 'admin-1');
    expect(invoicesRepository.update.mock.calls[2]?.[1]).toEqual(expect.objectContaining({ note: null }));
  });

  it('updateDraft updates line items and totals', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    invoicesRepository.update.mockResolvedValue({ ...draftInvoice, totalGross: 119 });

    const result = await service.updateDraft(
      'inv-1',
      { lineItems: [{ description: 'Updated', quantity: 1, unitPriceNet: 100 }] },
      'admin-1',
    );

    expect(result.id).toBe('inv-1');
    expect(invoiceLineItemsRepository.createMany).toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'invoice.manual_update' }));
  });

  it('issueDraft issues draft when profile is complete', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    customerProfilesService.findByUserId.mockResolvedValue({ userId: 'user-1' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);

    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'inv-1', paymentDueDays: 7, deliveryTermsCode: 'DAP' });

    const result = await service.issueDraft('inv-1', 'admin-1', {
      dueInDays: 7,
      deliveryTermsCode: DeliveryTermsCode.DAP,
      deliveryTermsPlace: ' Berlin ',
      deliveryTermsText: 'ignored for Incoterms',
    });

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('inv-1', {
      skipNotification: false,
      terms: {
        paymentDueDays: 7,
        deliveryTerms: { code: DeliveryTermsCode.DAP, place: 'Berlin', text: null },
      },
    });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'invoice.manual_issue',
        context: expect.objectContaining({ dueInDays: 7, deliveryTermsCode: 'DAP' }),
      }),
    );
    expect(result.id).toBe('inv-1');
  });

  it('issueDraft inherits terms when none are given', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    customerProfilesService.findByUserId.mockResolvedValue({ userId: 'user-1' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'inv-1', paymentDueDays: 14 });

    await service.issueDraft('inv-1', 'admin-1');

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('inv-1', {
      skipNotification: false,
      terms: { paymentDueDays: null, deliveryTerms: null },
    });
  });

  it('issueDraft with notifyCustomer false issues without emailing the customer', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    customerProfilesService.findByUserId.mockResolvedValue({ userId: 'user-1' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'inv-1', paymentDueDays: null });

    await service.issueDraft('inv-1', 'admin-1', { notifyCustomer: false });

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({ skipNotification: true }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ notifyCustomer: false }) }),
    );
  });

  it('issueDraft rejects custom delivery terms without text before issuing', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);
    customerProfilesService.findByUserId.mockResolvedValue({ userId: 'user-1' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);

    await expect(
      service.issueDraft('inv-1', 'admin-1', { deliveryTermsCode: DeliveryTermsCode.CUSTOM, deliveryTermsText: ' ' }),
    ).rejects.toThrow(BadRequestException);
    expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
  });

  it('getDetail enriches response with user email', async () => {
    invoiceService.getDetailById.mockResolvedValue({
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.DRAFT,
      lineItems: [],
      taxBreakdown: [],
    });

    const result = await service.getDetail('inv-1');

    expect(result.userEmail).toBe('user@example.com');
  });

  it('getDetail carries the delivery state (silently issued invoice can be sent)', async () => {
    invoicesRepository.findByIdOrThrow.mockResolvedValue({
      ...draftInvoice,
      status: InvoiceStatus.ISSUED,
      invoiceNumber: 'INV-2026-00001',
      sentAt: null,
    });

    const result = await service.getDetail('inv-1');

    expect(result).toEqual(
      expect.objectContaining({ sentAt: null, canSend: true, canSendCreditNote: false, voidDocumentSentAt: null }),
    );
  });

  describe('drafts held for an accepted offer', () => {
    const heldDraft = { ...draftInvoice, offerId: 'offer-1', scheduledIssueAt: new Date('2027-01-01T00:00:00Z') };
    const offerInvoiceRelease = { release: jest.fn() };
    const withRelease = new ManualInvoiceService(
      invoicesRepository as never,
      invoiceLineItemsRepository as never,
      subscriptionsRepository as never,
      usersRepository as never,
      invoiceService as never,
      invoiceIssuanceService as never,
      taxCalculationService as never,
      customerProfilesService as never,
      auditLog as never,
      invoiceTaxContextService as never,
      { findByIds: jest.fn().mockResolvedValue([]) } as never,
      new DocumentTermsStub(),
      undefined,
      undefined,
      offerInvoiceRelease as never,
    );

    beforeEach(() => {
      invoicesRepository.findByIdOrThrow.mockResolvedValue(heldDraft);
    });

    it('locks their lines: no update, no delete', async () => {
      await expect(withRelease.updateDraft('inv-1', { lineItems: [] } as never, 'admin-1')).rejects.toThrow(/locked/);
      await expect(withRelease.deleteDraft('inv-1', 'admin-1')).rejects.toThrow(/locked/);
      expect(invoiceLineItemsRepository.deleteByInvoiceId).not.toHaveBeenCalled();
      expect(invoicesRepository.delete).not.toHaveBeenCalled();
    });

    it('issues them through the offer release with the frozen offer terms (dialog terms ignored)', async () => {
      await withRelease.issueDraft('inv-1', 'admin-1', { dueInDays: 3, notifyCustomer: false } as never);

      expect(offerInvoiceRelease.release).toHaveBeenCalledWith('inv-1', {
        releasedBy: 'admin',
        adminUserId: 'admin-1',
        notifyCustomer: false,
      });
      expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
    });

    it('never issues them past the lock when the release service is missing', async () => {
      await expect(service.issueDraft('inv-1', 'admin-1')).rejects.toThrow(/locked/);
      expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
    });

    it('reports the hold state on the detail', async () => {
      await expect(withRelease.getDetail('inv-1')).resolves.toEqual(
        expect.objectContaining({
          offerId: 'offer-1',
          heldForOffer: true,
          scheduledIssueAt: '2027-01-01T00:00:00.000Z',
        }),
      );
    });
  });
});
