import { BadRequestException, NotFoundException } from '@nestjs/common';

import { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import type { InvoiceEntity } from '../entities/invoice.entity';

import { EurLimitService } from './eur-limit.service';
import { InvoiceService } from './invoice.service';
import { TaxCalculationService } from './tax-calculation.service';
import { TaxRateConfigService } from './tax-rate-config.service';

describe('InvoiceService', () => {
  const invoicesRepository = {
    create: jest.fn(),
    findById: jest.fn(),
    findByIdAndSubscriptionId: jest.fn(),
    findByIdForUser: jest.fn(),
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    claimDelivery: jest.fn(),
    releaseDelivery: jest.fn(),
  };
  const invoiceLineItemsRepository = {
    createMany: jest.fn(),
    findByInvoiceId: jest.fn(),
  };
  const customerProfilesRepository = {
    findByUserId: jest.fn(),
  };
  const subscriptionsRepository = {
    findById: jest.fn(),
  };
  const servicePlansRepository = {
    findById: jest.fn(),
  };
  const taxCalculationService = new TaxCalculationService(new TaxRateConfigService());
  const invoiceIssuanceService = {
    issueDraft: jest.fn(),
  };
  const invoicePdfService = {
    readPdf: jest.fn(),
    generateAndStore: jest.fn(),
    generateVoidDocumentAndStore: jest.fn(),
  };
  const invoiceVoidDocumentsRepository = {
    findByInvoiceId: jest.fn(),
    create: jest.fn(),
  };
  const billingIssuerConfig = {
    assertConfigured: jest.fn(),
    getConfig: jest.fn().mockReturnValue({
      name: 'Issuer',
      vatId: 'DE123',
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
    }),
  };
  const billingEmailPublisher = {
    publishVoidDocument: jest.fn(),
    publishInvoiceIssued: jest.fn(),
  };
  const auditLog = {
    log: jest.fn(),
  };
  const projectEffortReportService = {
    getPdfBufferForInvoice: jest.fn(),
  };
  const invoicePromotionApplicationsRepository = {
    createMany: jest.fn(),
  };
  const promotionApplicationService = {
    revertPromotionApplicationsForInvoice: jest.fn().mockResolvedValue(undefined),
  };
  const billingNotificationPublisher = {
    publishInvoice: jest.fn(),
    publishPayment: jest.fn(),
    publishSubscription: jest.fn(),
    publish: jest.fn(),
  };
  const customerTrustScoreService = {
    triggerRecomputeForUser: jest.fn(),
  };
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        einvoiceTaxCategoryCode: 'S',
        invoiceNoteKey: 'domestic_vat',
        invoiceNote: '',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
      buyerVatId: null,
      buyerCountry: 'DE',
      buyerCustomerType: 'consumer',
      issuerCountry: 'DE',
      countsTowardOssLedger: false,
    }),
  };
  const ossThresholdService = {
    recordCrossBorderB2cNet: jest.fn(),
    getDecision: jest.fn(),
  };
  const billingSearchIndexService = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  /** Transaction stub: credit-document count and the invoice status write go through the repository mocks. */
  let creditDocumentCount = 0;
  let lastWritten: unknown;
  const manager = {
    getRepository: () => ({
      count: async () => creditDocumentCount,
      update: async (id: string, patch: unknown) => {
        lastWritten = await invoicesRepository.update(id, patch);

        return lastWritten;
      },
    }),
  };
  const dataSource = { transaction: async (run: (m: unknown) => unknown) => await run(manager) };
  const documentSettlementService = { listForDocument: jest.fn(), apply: jest.fn() };
  const service = new InvoiceService(
    invoicesRepository as never,
    invoiceLineItemsRepository as never,
    customerProfilesRepository as never,
    subscriptionsRepository as never,
    servicePlansRepository as never,
    taxCalculationService,
    invoiceIssuanceService as never,
    invoicePdfService as never,
    invoiceVoidDocumentsRepository as never,
    billingEmailPublisher as never,
    billingIssuerConfig as never,
    auditLog as never,
    projectEffortReportService as never,
    invoicePromotionApplicationsRepository as never,
    promotionApplicationService as never,
    billingNotificationPublisher as never,
    customerTrustScoreService as never,
    invoiceTaxContextService as never,
    ossThresholdService as never,
    billingSearchIndexService as never,
    { findByIds: jest.fn().mockResolvedValue([]) } as never,
    dataSource as never,
    documentSettlementService as never,
  );
  const subscriptionId = 'sub-1';
  const userId = 'user-1';

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.BILLING_TAX_RATE_STANDARD = '19';
    process.env.BILLING_TAX_RATE_REDUCED = '7';
    delete process.env.BILLING_SKIP_FILE_CACHE;
    invoiceTaxContextService.resolveForUser.mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        chargeVat: true,
        einvoiceTaxCategoryCode: 'S',
        invoiceNoteKey: 'domestic_vat',
        invoiceNote: '',
        issuerIsInEu: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
      buyerVatId: null,
      buyerCountry: 'DE',
      buyerCustomerType: 'consumer',
      issuerCountry: 'DE',
      countsTowardOssLedger: false,
    });
    subscriptionsRepository.findById.mockResolvedValue({
      id: subscriptionId,
      planId: 'plan-1',
      number: 'SUB-2026-00001',
      currentPeriodStart: new Date('2026-05-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-06-01T00:00:00Z'),
    });
    servicePlansRepository.findById.mockResolvedValue({
      id: 'plan-1',
      billingIntervalType: 'month',
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      billingIntervalValue: 1,
    });
  });

  describe('createAndIssue', () => {
    it('creates draft then issues invoice', async () => {
      const draft = { id: 'inv-1', subscriptionId, userId, status: InvoiceStatus.DRAFT } as InvoiceEntity;

      invoicesRepository.create.mockResolvedValue(draft);
      invoiceLineItemsRepository.createMany.mockResolvedValue([]);
      invoiceIssuanceService.issueDraft.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-2026-00001',
      });

      const result = await service.createAndIssue({
        subscriptionId,
        userId,
        lineInputs: [{ description: 'Plan', quantity: 1, unitPriceNet: 100, taxCategory: TaxCategory.STANDARD }],
      });

      expect(result).toEqual({ invoiceRefId: 'inv-1', invoiceNumber: 'INV-2026-00001' });
      expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('inv-1');
    });
  });

  describe('voidInvoice', () => {
    beforeEach(() => {
      creditDocumentCount = 0;
      lastWritten = undefined;
      documentSettlementService.listForDocument.mockResolvedValue([]);
      invoicesRepository.findByIdOrThrow.mockImplementation(async () => lastWritten);
    });

    it('refuses to void an invoice that already has partial credit notes', async () => {
      creditDocumentCount = 1;
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.PARTIALLY_PAID,
        balanceDue: 50,
      });

      await expect(service.voidInvoice('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
      expect(invoicesRepository.update).not.toHaveBeenCalled();
      expect(invoicePdfService.generateVoidDocumentAndStore).not.toHaveBeenCalled();
    });

    it('refuses to void an invoice with received payments', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.PARTIALLY_PAID,
        balanceDue: 50,
      });
      documentSettlementService.listForDocument.mockResolvedValue([{ type: 'payment', amount: '69' }]);

      await expect(service.voidInvoice('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns customer credit applied to the invoice to its source document', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.PARTIALLY_PAID,
        balanceDue: 50,
      });
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue({ documentNumber: 'x', pdfStorageKey: 'y' });
      documentSettlementService.listForDocument.mockResolvedValue([
        { type: 'credit_transfer_in', amount: '20', relatedDocumentId: 'inv-0' },
      ]);
      invoicesRepository.update.mockResolvedValue({ id: 'inv-1', status: InvoiceStatus.VOID });

      await service.voidInvoice('inv-1', subscriptionId);

      expect(documentSettlementService.apply).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'inv-1',
          type: 'credit_transfer_out',
          amount: 20,
          relatedDocumentId: 'inv-0',
        }),
        manager,
      );
      expect(documentSettlementService.apply).toHaveBeenCalledWith(
        expect.objectContaining({ documentId: 'inv-0', type: 'credit_transfer_in', amount: 20 }),
        manager,
      );
    });

    it('voids issued invoice and stores credit note PDF', async () => {
      const invoice = {
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
        language: 'de',
      } as InvoiceEntity;

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(invoice);
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue(null);
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId, firstName: 'A' });
      invoicePdfService.generateVoidDocumentAndStore.mockResolvedValue({
        storageKey: 'sub-1/inv-1-void.pdf',
        documentNumber: 'INV-2026-00001-CN',
      });
      invoicesRepository.update.mockResolvedValue({ ...invoice, status: InvoiceStatus.VOID, balanceDue: 0 });

      const result = await service.voidInvoice('inv-1', subscriptionId, 'admin-1');

      expect(result.status).toBe(InvoiceStatus.VOID);
      expect(invoicePdfService.generateVoidDocumentAndStore).toHaveBeenCalled();
      expect(invoiceVoidDocumentsRepository.create).toHaveBeenCalledWith({
        invoiceId: 'inv-1',
        documentNumber: 'INV-2026-00001-CN',
        pdfStorageKey: 'sub-1/inv-1-void.pdf',
        note: null,
        // The credit note inherits the language of the voided invoice.
        language: 'de',
      });
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'invoice.void' }));
      expect(billingEmailPublisher.publishVoidDocument).toHaveBeenCalledWith(
        invoice,
        'sub-1/inv-1-void.pdf',
        'INV-2026-00001-CN',
      );
    });

    it('does not resend void document email when void document already exists', async () => {
      const invoice = {
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.ISSUED,
      } as InvoiceEntity;

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(invoice);
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue({
        documentNumber: 'INV-2026-00001-CN',
        pdfStorageKey: 'sub-1/inv-1-void.pdf',
      });
      invoicesRepository.update.mockResolvedValue({ ...invoice, status: InvoiceStatus.VOID });

      await service.voidInvoice('inv-1', subscriptionId);

      expect(billingEmailPublisher.publishVoidDocument).not.toHaveBeenCalled();
    });

    it('throws when invoice not found', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(null);

      await expect(service.voidInvoice('inv-1', subscriptionId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws when invoice has no invoice number', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
      });

      await expect(service.voidInvoice('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws when invoice is paid', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.PAID,
      });

      await expect(service.voidInvoice('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns invoice unchanged when already void', async () => {
      const voided = { id: 'inv-1', subscriptionId, status: InvoiceStatus.VOID } as InvoiceEntity;

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(voided);

      const result = await service.voidInvoice('inv-1', subscriptionId);

      expect(result).toBe(voided);
      expect(invoicesRepository.update).not.toHaveBeenCalled();
    });

    it('voids project invoice without subscription id via findById', async () => {
      const invoice = {
        id: 'inv-1',
        userId,
        invoiceNumber: 'INV-2026-00002',
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
      } as InvoiceEntity;

      invoicesRepository.findById.mockResolvedValue(invoice);
      invoicesRepository.update.mockResolvedValue({ ...invoice, status: InvoiceStatus.VOID, balanceDue: 0 });

      const result = await service.voidInvoice('inv-1', null, 'admin-1', undefined, { skipNotification: true });

      expect(invoicesRepository.findById).toHaveBeenCalledWith('inv-1');
      expect(result.status).toBe(InvoiceStatus.VOID);
    });

    it('skips void notification when skipNotification is set', async () => {
      const invoice = {
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
      } as InvoiceEntity;

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(invoice);
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue(null);
      invoicesRepository.update.mockResolvedValue({ ...invoice, status: InvoiceStatus.VOID, balanceDue: 0 });

      await service.voidInvoice('inv-1', subscriptionId, 'admin-1', undefined, { skipNotification: true });

      expect(invoicePdfService.generateVoidDocumentAndStore).not.toHaveBeenCalled();
      expect(billingEmailPublisher.publishVoidDocument).not.toHaveBeenCalled();
      expect(invoicesRepository.update).toHaveBeenCalled();
    });

    describe('credit note note', () => {
      const invoice = {
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.ISSUED,
        balanceDue: 119,
        note: 'Invoice note',
      } as InvoiceEntity;

      beforeEach(() => {
        invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(invoice);
        invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue(null);
        invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
        customerProfilesRepository.findByUserId.mockResolvedValue({ userId, firstName: 'A' });
        invoicePdfService.generateVoidDocumentAndStore.mockResolvedValue({
          storageKey: 'sub-1/inv-1-void.pdf',
          documentNumber: 'INV-2026-00001-CN',
        });
        invoicesRepository.update.mockResolvedValue({ ...invoice, status: InvoiceStatus.VOID, balanceDue: 0 });
      });

      it('prints and stores the normalized note on the credit note', async () => {
        await service.voidInvoice('inv-1', subscriptionId, 'admin-1', undefined, {
          note: '  Cancelled\u0000 on request ',
        });

        expect(invoicePdfService.generateVoidDocumentAndStore.mock.calls[0]?.[7]).toBe('Cancelled on request');
        expect(invoiceVoidDocumentsRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ note: 'Cancelled on request' }),
        );
        expect(auditLog.log).toHaveBeenCalledWith(
          expect.objectContaining({
            process: 'invoice.void',
            context: expect.objectContaining({ hasCreditNoteNote: true }),
          }),
        );
      });

      it('never copies the invoice note onto the credit note', async () => {
        await service.voidInvoice('inv-1', subscriptionId, 'admin-1');

        expect(invoicePdfService.generateVoidDocumentAndStore.mock.calls[0]?.[7]).toBeNull();
      });

      it('stores the credit note right away when a note is given without notification', async () => {
        await service.voidInvoice('inv-1', subscriptionId, 'admin-1', undefined, {
          skipNotification: true,
          note: 'Duplicate',
        });

        expect(invoiceVoidDocumentsRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ note: 'Duplicate' }),
        );
        expect(billingEmailPublisher.publishVoidDocument).not.toHaveBeenCalled();
      });

      it('regenerates a missing credit note PDF with its stored note', async () => {
        invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
          ...invoice,
          status: InvoiceStatus.VOID,
          voidedAt: new Date('2026-06-10'),
        });
        invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue({
          pdfStorageKey: 'sub-1/inv-1-void.pdf',
          note: 'Stored note',
        });
        invoicePdfService.readPdf
          .mockRejectedValueOnce(new Error('missing'))
          .mockRejectedValueOnce(new Error('missing'));
        invoicePdfService.readPdf.mockResolvedValueOnce(Buffer.from('pdf'));

        await service.getVoidPdfBuffer('inv-1', subscriptionId);

        expect(invoicePdfService.generateVoidDocumentAndStore.mock.calls[0]?.[7]).toBe('Stored note');
        expect(invoiceVoidDocumentsRepository.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('mapToResponse', () => {
    it('sets capability flags from invoice state', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        totalGross: 119,
        pdfStorageKey: 'sub-1/inv-1.pdf',
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canPay).toBe(true);
      expect(response.canDownload).toBe(true);
      expect(response.canPreview).toBe(true);
      expect(response.canDownloadVoidDocument).toBe(false);
      expect(response.balance).toBe(50);
      expect(response.totalGross).toBe(119);
      expect(response.issuedAt).toBeNull();
    });

    it('returns the issue date for issued invoices', () => {
      const issuedAt = new Date('2026-10-01T00:00:00Z');
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        createdAt: new Date('2026-10-29T00:00:00Z'),
        issuedAt,
      } as InvoiceEntity);

      expect(response.issuedAt).toBe(issuedAt);
    });

    it('blocks canPay when balance is below the minimum checkout amount', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 0.99,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canPay).toBe(false);
      expect(response.balance).toBe(0.99);
      expect(response.belowMinimumPayment).toBe(true);
    });

    it('compares foreign-currency balances with the EUR minimum once the page rates are primed', async () => {
      const fx = { findRate: jest.fn().mockResolvedValue({ rate: 1.5, rateDate: '2026-12-01', source: 'ecb' }) };
      // Positional dependencies are unused by mapToResponse; the last one is the EUR limit service.
      const withLimits = new (InvoiceService as unknown as new (...args: unknown[]) => InvoiceService)(
        ...Array.from({ length: 25 }, () => ({})),
        new EurLimitService(fx as never),
      );
      const invoice = {
        id: 'inv-usd',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 1.2,
        currency: 'USD',
        createdAt: new Date(),
      } as InvoiceEntity;

      await withLimits.primePaymentLimits([invoice, { ...invoice, currency: 'EUR' }]);

      // 1.20 USD = 0.80 EUR < 1 EUR, as in the payment check
      expect(withLimits.mapToResponse(invoice)).toEqual(
        expect.objectContaining({ canPay: false, belowMinimumPayment: true }),
      );
      expect(fx.findRate).toHaveBeenCalledTimes(1);
    });

    it('blocks canPay while auto-payment is in progress', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        autoPaymentStatus: AutoPaymentStatus.RETRYING,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canPay).toBe(false);
      expect(response.autoPaymentStatus).toBe(AutoPaymentStatus.RETRYING);
    });

    it('allows canPay while auto-payment is only scheduled', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        autoPaymentStatus: AutoPaymentStatus.SCHEDULED,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canPay).toBe(true);
      expect(response.autoPaymentStatus).toBe(AutoPaymentStatus.SCHEDULED);
    });

    it('exposes void document capability for voided invoices', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.VOID,
        balanceDue: 0,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canDownloadVoidDocument).toBe(true);
      expect(response.voidDocumentNumber).toBe('INV-2026-00001-CN');
    });

    it('allows download for issued invoices without stored PDF key', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canDownload).toBe(true);
    });

    it('allows effort report download for issued project invoices without stored report key', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        projectId: 'project-1',
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canDownloadEffortReport).toBe(true);
    });

    it('does not allow effort report download for non-project invoices', () => {
      const response = service.mapToResponse({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        balanceDue: 50,
        createdAt: new Date(),
      } as InvoiceEntity);

      expect(response.canDownloadEffortReport).toBe(false);
    });
  });

  describe('getPdfBuffer', () => {
    it('reads PDF when storage key exists', async () => {
      const buffer = Buffer.from('pdf');

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        pdfStorageKey: 'sub-1/inv-1.pdf',
      });
      invoicePdfService.readPdf.mockResolvedValue(buffer);

      await expect(service.getPdfBuffer('inv-1', subscriptionId)).resolves.toBe(buffer);
    });

    it('regenerates PDF when BILLING_SKIP_FILE_CACHE is true', async () => {
      const buffer = Buffer.from('regenerated');

      process.env.BILLING_SKIP_FILE_CACHE = 'true';
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        status: InvoiceStatus.ISSUED,
        pdfStorageKey: 'sub-1/inv-1.pdf',
      });
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId, firstName: 'A' });
      invoicePdfService.generateAndStore.mockResolvedValue('sub-1/inv-1.pdf');
      invoicePdfService.readPdf.mockResolvedValue(buffer);
      invoicesRepository.update.mockResolvedValue({});

      await expect(service.getPdfBuffer('inv-1', subscriptionId)).resolves.toBe(buffer);

      expect(invoicePdfService.generateAndStore).toHaveBeenCalled();
      expect(invoicePdfService.readPdf).toHaveBeenCalledTimes(1);
      expect(invoicePdfService.readPdf).toHaveBeenCalledWith('sub-1/inv-1.pdf');
    });

    it('generates PDF on demand when storage key is missing', async () => {
      const buffer = Buffer.from('pdf');

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        status: InvoiceStatus.ISSUED,
        pdfStorageKey: null,
      });
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId, firstName: 'A' });
      invoicePdfService.generateAndStore.mockResolvedValue('sub-1/inv-1.pdf');
      invoicePdfService.readPdf.mockResolvedValue(buffer);
      invoicesRepository.update.mockResolvedValue({});

      await expect(service.getPdfBuffer('inv-1', subscriptionId)).resolves.toBe(buffer);
      expect(invoicePdfService.generateAndStore).toHaveBeenCalled();
      expect(invoicesRepository.update).toHaveBeenCalledWith('inv-1', { pdfStorageKey: 'sub-1/inv-1.pdf' });
    });

    it('throws when invoice is draft', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.DRAFT,
      });

      await expect(service.getPdfBuffer('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getDetailForUser', () => {
    it('returns invoice detail for user-owned manual invoice', async () => {
      const invoice = {
        id: 'inv-manual',
        userId,
        subscriptionId: null,
        status: InvoiceStatus.ISSUED,
        currency: 'EUR',
        subtotalNet: 100,
        taxTotal: 19,
        totalGross: 119,
        balanceDue: 119,
        createdAt: new Date('2026-06-01'),
      } as InvoiceEntity;

      invoicesRepository.findByIdForUser.mockResolvedValue(invoice);
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([
        {
          description: 'Consulting',
          quantity: 1,
          unitPriceNet: 100,
          taxCategory: TaxCategory.STANDARD,
          taxRate: 19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
        },
      ]);

      const detail = await service.getDetailForUser('inv-manual', userId);

      expect(detail.id).toBe('inv-manual');
      expect(detail.subscriptionId).toBeNull();
      expect(detail.lineItems).toHaveLength(1);
    });

    it('throws when invoice not found for user', async () => {
      invoicesRepository.findByIdForUser.mockResolvedValue(null);

      await expect(service.getDetailForUser('missing', userId)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getEffortReportPdfBuffer', () => {
    it('delegates to project effort report service', async () => {
      const buffer = Buffer.from('effort-report');

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
        projectId: 'p1',
        effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
      });
      projectEffortReportService.getPdfBufferForInvoice.mockResolvedValue(buffer);

      await expect(service.getEffortReportPdfBuffer('inv-1', subscriptionId)).resolves.toBe(buffer);
    });

    it('throws when invoice is draft', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.DRAFT,
      });

      await expect(service.getEffortReportPdfBuffer('inv-1', subscriptionId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('getPdfBufferForUser', () => {
    it('returns PDF buffer for user-owned invoice', async () => {
      const buffer = Buffer.from('pdf');
      const invoice = {
        id: 'inv-manual',
        userId,
        subscriptionId: null,
        status: InvoiceStatus.ISSUED,
        pdfStorageKey: 'manual/user/inv-manual.pdf',
      } as InvoiceEntity;

      invoicesRepository.findByIdForUser.mockResolvedValue(invoice);
      invoicesRepository.findByIdOrThrow.mockResolvedValue(invoice);
      invoicePdfService.readPdf.mockResolvedValue(buffer);

      await expect(service.getPdfBufferForUser('inv-manual', userId)).resolves.toBe(buffer);
    });

    it('throws when invoice not found for user', async () => {
      invoicesRepository.findByIdForUser.mockResolvedValue(null);

      await expect(service.getPdfBufferForUser('missing', userId)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getVoidPdfBufferForUser', () => {
    it('returns void PDF buffer for user-owned invoice', async () => {
      const buffer = Buffer.from('void-pdf');
      const invoice = {
        id: 'inv-manual',
        userId,
        subscriptionId: null,
        status: InvoiceStatus.VOID,
        invoiceNumber: 'INV-2026-00002',
        voidedAt: new Date('2026-06-10'),
      } as InvoiceEntity;

      invoicesRepository.findByIdForUser.mockResolvedValue(invoice);
      invoicesRepository.findByIdOrThrow.mockResolvedValue(invoice);
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue({
        pdfStorageKey: 'manual/user/inv-manual-void.pdf',
      });
      invoicePdfService.readPdf.mockResolvedValue(buffer);

      await expect(service.getVoidPdfBufferForUser('inv-manual', userId)).resolves.toBe(buffer);
    });
  });

  describe('getVoidPdfBuffer', () => {
    it('reads stored void document PDF', async () => {
      const buffer = Buffer.from('void-pdf');

      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        userId,
        invoiceNumber: 'INV-2026-00001',
        status: InvoiceStatus.VOID,
        voidedAt: new Date('2026-06-10'),
      });
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue({
        pdfStorageKey: 'sub-1/inv-1-void.pdf',
      });
      invoicePdfService.readPdf.mockResolvedValue(buffer);

      await expect(service.getVoidPdfBuffer('inv-1', subscriptionId)).resolves.toBe(buffer);
    });

    it('throws when invoice is not void', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue({
        id: 'inv-1',
        subscriptionId,
        status: InvoiceStatus.ISSUED,
      });

      await expect(service.getVoidPdfBuffer('inv-1', subscriptionId)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('finalize and send', () => {
    const issued = {
      id: 'inv-1',
      subscriptionId,
      userId,
      invoiceNumber: 'INV-2026-00001',
      status: InvoiceStatus.ISSUED,
      pdfStorageKey: 'sub-1/inv-1.pdf',
      sentAt: null,
      balanceDue: 119,
    } as unknown as InvoiceEntity;

    it('records voidDocumentSentAt when the credit note was emailed', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(issued);
      invoicesRepository.findByIdOrThrow.mockResolvedValue({ ...issued, status: InvoiceStatus.VOID });
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue(null);
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId });
      invoicePdfService.generateVoidDocumentAndStore.mockResolvedValue({
        storageKey: 'sub-1/inv-1-void.pdf',
        documentNumber: 'INV-2026-00001-CN',
      });
      documentSettlementService.listForDocument.mockResolvedValue([]);
      billingEmailPublisher.publishVoidDocument.mockResolvedValue(true);

      await service.voidInvoice('inv-1', subscriptionId, 'admin-1');

      expect(invoicesRepository.update).toHaveBeenCalledWith('inv-1', {
        voidDocumentSentAt: expect.any(Date),
        voidDocumentSentVia: 'email',
      });
    });

    it('does not record voidDocumentSentAt when the void was silent or no mail was queued', async () => {
      invoicesRepository.findByIdAndSubscriptionId.mockResolvedValue(issued);
      invoicesRepository.findByIdOrThrow.mockResolvedValue({ ...issued, status: InvoiceStatus.VOID });
      invoiceVoidDocumentsRepository.findByInvoiceId.mockResolvedValue(null);
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId });
      invoicePdfService.generateVoidDocumentAndStore.mockResolvedValue({
        storageKey: 'sub-1/inv-1-void.pdf',
        documentNumber: 'INV-2026-00001-CN',
      });
      documentSettlementService.listForDocument.mockResolvedValue([]);
      billingEmailPublisher.publishVoidDocument.mockResolvedValue(false);

      await service.voidInvoice('inv-1', subscriptionId, 'admin-1');
      await service.voidInvoice('inv-1', subscriptionId, 'admin-1', {}, { skipNotification: true });

      expect(billingEmailPublisher.publishVoidDocument).toHaveBeenCalledTimes(1);
      expect(invoicesRepository.update).not.toHaveBeenCalledWith('inv-1', {
        voidDocumentSentAt: expect.any(Date),
        voidDocumentSentVia: 'email',
      });
    });

    it.each([
      ['a draft', { status: InvoiceStatus.DRAFT }],
      ['a voided invoice', { status: InvoiceStatus.VOID }],
      ['an invoice without number', { invoiceNumber: null }],
      ['an invoice already sent', { sentAt: new Date('2026-01-01T00:00:00Z') }],
    ])('assertInvoiceSendable refuses %s', (_label, patch) => {
      expect(() => service.assertInvoiceSendable({ ...issued, ...patch } as InvoiceEntity)).toThrow(
        BadRequestException,
      );
    });

    it.each([
      ['an issued invoice', { status: InvoiceStatus.ISSUED }],
      ['a credit note already sent', { status: InvoiceStatus.VOID, voidDocumentSentAt: new Date('2026-02-02') }],
    ])('assertCreditNoteSendable refuses %s', (_label, patch) => {
      expect(() => service.assertCreditNoteSendable({ ...issued, ...patch } as InvoiceEntity)).toThrow(
        BadRequestException,
      );
    });

    it('markInvoiceSent records a manual send at the given time without emailing', async () => {
      const sentAt = new Date(Date.now() - 60_000);

      invoicesRepository.claimDelivery.mockResolvedValue(true);
      invoicesRepository.findByIdOrThrow.mockResolvedValue({ ...issued, sentAt, sentVia: 'manual' });

      const result = await service.markInvoiceSent(issued, sentAt);

      expect(invoicesRepository.claimDelivery).toHaveBeenCalledWith('inv-1', 'sentAt', sentAt, 'manual');
      expect(billingEmailPublisher.publishInvoiceIssued).not.toHaveBeenCalled();
      expect(result.sentVia).toBe('manual');
    });

    it('markInvoiceSent refuses a future time and a concurrent send', async () => {
      await expect(service.markInvoiceSent(issued, new Date(Date.now() + 3_600_000))).rejects.toThrow(/future/);

      invoicesRepository.claimDelivery.mockResolvedValue(false);
      await expect(service.markInvoiceSent(issued)).rejects.toThrow(/already been sent/);
    });

    it('markVoidDocumentSent records a manual credit note send', async () => {
      const voided = { ...issued, status: InvoiceStatus.VOID, voidedAt: new Date('2026-02-01T00:00:00Z') };

      invoicesRepository.claimDelivery.mockResolvedValue(true);
      invoicesRepository.findByIdOrThrow.mockResolvedValue(voided);

      await service.markVoidDocumentSent(voided as InvoiceEntity);

      expect(invoicesRepository.claimDelivery).toHaveBeenCalledWith(
        'inv-1',
        'voidDocumentSentAt',
        expect.any(Date),
        'manual',
      );
    });
  });
});
