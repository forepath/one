import { BadRequestException, ConflictException } from '@nestjs/common';

import { TaxCategory } from '../../constants/tax-category.constants';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { TaxRateConfigService } from '../../services/tax-rate-config.service';
import { ProjectPricingModel } from '../entities/project.enums';

import { buildProjectTravelLines, ProjectBillingService } from './project-billing.service';

describe('ProjectBillingService', () => {
  const dataSource = {
    options: { type: 'sqlite' },
    transaction: jest.fn(async (callback: (manager: unknown) => Promise<unknown>) => callback({})),
  };
  const projectsRepository = {
    findByIdOrThrow: jest.fn(),
    incrementBilledAmountNet: jest.fn(),
    findUnbilledTripsInRangeForUpdate: jest.fn(),
    markTripsBilled: jest.fn(),
    unbilledTravelBounds: jest.fn(),
  };
  const notifications = { publish: jest.fn() };
  const timeEntriesRepository = {
    findUnbilledByProjectInRangeForUpdate: jest.fn(),
    findUnbilledTimeBounds: jest.fn(),
    markBilled: jest.fn(),
  };
  const subscriptionsRepository = { findByIdOrThrow: jest.fn() };
  const invoicesRepository = { update: jest.fn() };
  const customerProfilesService = {
    getByUserId: jest.fn(),
    isProfileComplete: jest.fn(),
  };
  const invoiceService = { createDraft: jest.fn(), voidInvoice: jest.fn() };
  const invoiceIssuanceService = { issueDraft: jest.fn() };
  const billingEmailPublisher = { publishInvoiceIssued: jest.fn().mockResolvedValue(true) };
  const taxCalculationService = new TaxCalculationService(new TaxRateConfigService());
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
    }),
  };
  const auditLog = { log: jest.fn() };
  const projectBoardSummary = { emitSummaryChanged: jest.fn() };
  const projectEffortReportService = {
    generateAndStoreForBilling: jest.fn().mockResolvedValue('sub-1/inv-1-effort-report.pdf'),
  };
  let service: ProjectBillingService;
  const project = {
    id: 'p1',
    userId: 'u1',
    name: 'Proj',
    hourlyRateNet: 100,
    currency: 'EUR',
  };
  const from = '2026-06-01T08:00:00.000Z';
  const to = '2026-06-01T17:00:00.000Z';

  beforeEach(() => {
    jest.resetAllMocks();
    dataSource.transaction.mockImplementation(async (callback) => callback({}));
    projectEffortReportService.generateAndStoreForBilling.mockResolvedValue('sub-1/inv-1-effort-report.pdf');
    timeEntriesRepository.markBilled.mockImplementation(async (_projectId: string, ids: string[]) => ids.length);
    projectsRepository.findUnbilledTripsInRangeForUpdate.mockResolvedValue([]);
    projectsRepository.markTripsBilled.mockImplementation(async (_projectId: string, trips: unknown[]) => trips.length);
    invoiceService.voidInvoice.mockResolvedValue({ id: 'inv-1', status: 'void' });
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
    });
    service = new ProjectBillingService(
      dataSource as never,
      projectsRepository as never,
      timeEntriesRepository as never,
      subscriptionsRepository as never,
      invoicesRepository as never,
      customerProfilesService as never,
      invoiceService as never,
      invoiceIssuanceService as never,
      billingEmailPublisher as never,
      taxCalculationService,
      invoiceTaxContextService as never,
      auditLog as never,
      projectBoardSummary as never,
      projectEffortReportService as never,
      undefined,
      undefined,
      notifications as never,
    );
  });

  it('rejects when customer profile incomplete', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue(null);
    customerProfilesService.isProfileComplete.mockReturnValue(false);

    await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(BadRequestException);
  });

  it('rejects when subscription does not belong to project user', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'other-user' });

    await expect(service.billUnbilledTime('p1', 'admin-1', { from, to, subscriptionId: 'sub-1' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects when no unbilled entries in range', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([]);

    await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(BadRequestException);
    expect(dataSource.transaction).toHaveBeenCalled();
  });

  it('rejects invalid range', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);

    await expect(
      service.billUnbilledTime('p1', 'admin-1', {
        from: to,
        to: from,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects project billing when payable gross is below checkout minimum', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({
      ...project,
      hourlyRateNet: 0.5,
    });
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([{ id: 'e1', durationMinutes: 60 }]);

    await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(
      /below the minimum payment amount/,
    );
    expect(invoiceService.createDraft).not.toHaveBeenCalled();
  });

  it('bills unbilled entries within range', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
      { id: 'e1', durationMinutes: 60 },
      { id: 'e2', durationMinutes: 30 },
    ]);
    invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
    });
    invoicesRepository.update.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
      effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
    });

    billingEmailPublisher.publishInvoiceIssued.mockResolvedValue(true);

    const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

    expect(result.billedMinutes).toBe(90);
    expect(result.amountNet).toBe(150);
    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('draft-1', { skipNotification: true });
    expect(timeEntriesRepository.markBilled).toHaveBeenCalledWith('p1', ['e1', 'e2'], 'inv-1', expect.any(Date));
    expect(billingEmailPublisher.publishInvoiceIssued).toHaveBeenCalledWith(
      expect.objectContaining({
        pdfStorageKey: 'sub-1/inv-1.pdf',
        effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
      }),
      'sub-1/inv-1.pdf',
    );
    expect(projectEffortReportService.generateAndStoreForBilling).toHaveBeenCalledWith(
      { id: 'inv-1', invoiceNumber: 'INV-1', pdfStorageKey: 'sub-1/inv-1.pdf' },
      project,
      expect.any(Array),
      expect.any(Date),
      expect.any(Date),
      [],
    );
    expect(invoicesRepository.update).toHaveBeenCalledWith('inv-1', {
      effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
    });
    expect(invoiceService.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        projectId: 'p1',
        lineInputs: [
          expect.objectContaining({
            description: expect.stringMatching(/Proj \(.*–.*\)/),
            quantity: 1.5,
            unitPriceNet: 100,
            taxCategory: TaxCategory.STANDARD,
          }),
        ],
      }),
    );
    expect(projectBoardSummary.emitSummaryChanged).toHaveBeenCalledWith(project);
    expect(projectsRepository.incrementBilledAmountNet).toHaveBeenCalledWith('p1', 150);
    expect(invoicesRepository.update).toHaveBeenCalledWith('inv-1', { sentAt: expect.any(Date), sentVia: 'email' });
  });

  it('bills in the billing currency of the terms and freezes it with the first bill', async () => {
    const billingTerms = {
      resolve: jest.fn().mockResolvedValue({
        currency: 'USD',
        baseCurrency: 'EUR',
        frozen: false,
        fxRate: 1.1,
        fxRateDate: '2026-06-01',
        hourlyRateNet: 120,
        travelPricePerKmNet: null,
        travelPricePerHourNet: null,
        priceLimitNet: null,
        billedAmountNet: 0,
      }),
    };
    const withTerms = new ProjectBillingService(
      dataSource as never,
      { ...projectsRepository, freezeBillingCurrency: jest.fn().mockResolvedValue(true) } as never,
      timeEntriesRepository as never,
      subscriptionsRepository as never,
      invoicesRepository as never,
      customerProfilesService as never,
      invoiceService as never,
      invoiceIssuanceService as never,
      billingEmailPublisher as never,
      taxCalculationService,
      invoiceTaxContextService as never,
      auditLog as never,
      projectBoardSummary as never,
      projectEffortReportService as never,
      undefined,
      undefined,
      notifications as never,
      billingTerms as never,
    );

    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([{ id: 'e1', durationMinutes: 60 }]);
    invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'k.pdf',
    });
    invoicesRepository.update.mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-1', pdfStorageKey: 'k.pdf' });

    const result = await withTerms.billUnbilledTime('p1', 'admin-1', { from, to, notifyCustomer: false });

    expect(invoiceService.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'USD',
        lineInputs: [expect.objectContaining({ quantity: 1, unitPriceNet: 120 })],
      }),
    );
    expect(result).toMatchObject({ amountNet: 120, currency: 'USD' });
    const repo = (withTerms as unknown as { projectsRepository: { freezeBillingCurrency: jest.Mock } })
      .projectsRepository;

    expect(repo.freezeBillingCurrency).toHaveBeenCalledWith('p1', 'USD', 1.1, '2026-06-01');
    expect(projectsRepository.incrementBilledAmountNet).toHaveBeenCalledWith('p1', 120);
    expect(notifications.publish).toHaveBeenCalledWith(
      'project.effort_billed',
      expect.objectContaining({ currency: 'USD', hourlyRateNet: 120 }),
      'u1',
    );
  });

  it('bills silently with notifyCustomer false (no email, sentAt unset)', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([{ id: 'e1', durationMinutes: 60 }]);
    invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
    });
    invoicesRepository.update.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
      effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
    });

    await service.billUnbilledTime('p1', 'admin-1', { from, to, notifyCustomer: false });

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('draft-1', { skipNotification: true });
    expect(billingEmailPublisher.publishInvoiceIssued).not.toHaveBeenCalled();
    expect(invoicesRepository.update).not.toHaveBeenCalledWith('inv-1', { sentAt: expect.any(Date), sentVia: 'email' });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ notifyCustomer: false }) }),
    );
  });

  it('voids duplicate invoice when entries were billed concurrently', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
      { id: 'e1', durationMinutes: 60 },
      { id: 'e2', durationMinutes: 30 },
    ]);
    invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-1', subscriptionId: null });
    timeEntriesRepository.markBilled.mockResolvedValue(1);

    await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(ConflictException);
    expect(invoiceService.voidInvoice).toHaveBeenCalledWith(
      'inv-1',
      null,
      'admin-1',
      expect.objectContaining({ reason: 'concurrent_bill_abort' }),
      { skipNotification: true },
    );
    expect(projectEffortReportService.generateAndStoreForBilling).not.toHaveBeenCalled();
    expect(invoicesRepository.update).not.toHaveBeenCalled();
    expect(billingEmailPublisher.publishInvoiceIssued).not.toHaveBeenCalled();
    expect(projectsRepository.incrementBilledAmountNet).not.toHaveBeenCalled();
  });

  it('combines custom line items with generated time line', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
    customerProfilesService.isProfileComplete.mockReturnValue(true);
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'u1' });
    timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([{ id: 'e1', durationMinutes: 60 }]);
    invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
    });
    invoicesRepository.update.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      pdfStorageKey: 'sub-1/inv-1.pdf',
      effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
    });

    const result = await service.billUnbilledTime('p1', 'admin-1', {
      from,
      to,
      subscriptionId: 'sub-1',
      lineItems: [{ description: 'Materials', quantity: 1, unitPriceNet: 25 }],
      note: 'Sprint 3',
    });

    expect(result.billedMinutes).toBe(60);
    expect(result.amountNet).toBe(125);
    expect(invoiceService.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        note: 'Sprint 3',
        lineInputs: [
          expect.objectContaining({
            description: expect.stringMatching(/Proj \(.*–.*\)/),
            quantity: 1,
            unitPriceNet: 100,
          }),
          expect.objectContaining({ description: 'Materials', unitPriceNet: 25 }),
        ],
      }),
    );
  });

  it('returns unbilled time bounds', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue(project);
    timeEntriesRepository.findUnbilledTimeBounds.mockResolvedValue({
      from: new Date(from),
      to: new Date(to),
      entryCount: 2,
    });

    const bounds = await service.getUnbilledTimeBounds('p1');

    expect(bounds).toEqual({
      from: new Date(from),
      to: new Date(to),
      entryCount: 2,
      tripCount: 0,
    });
  });

  describe('pricing models', () => {
    const issueMocks = (): void => {
      customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
      customerProfilesService.isProfileComplete.mockReturnValue(true);
      invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
      invoiceIssuanceService.issueDraft.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        pdfStorageKey: 'sub-1/inv-1.pdf',
      });
      invoicesRepository.update.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        pdfStorageKey: 'sub-1/inv-1.pdf',
        effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
      });
    };

    it('bills capped time unchanged while below the maximum price', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        ...project,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: 1000,
        billedAmountNet: 0,
      });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 120 },
      ]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(result.amountNet).toBe(200);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [expect.objectContaining({ quantity: 2, unitPriceNet: 100 })],
        }),
      );
      expect(projectsRepository.incrementBilledAmountNet).toHaveBeenCalledWith('p1', 200);
    });

    it('limits capped time to the remaining maximum price (read inside the lock)', async () => {
      projectsRepository.findByIdOrThrow
        .mockResolvedValueOnce({
          ...project,
          pricingModel: ProjectPricingModel.CAPPED,
          priceLimitNet: 1000,
          billedAmountNet: 0,
        })
        .mockResolvedValueOnce({
          ...project,
          pricingModel: ProjectPricingModel.CAPPED,
          priceLimitNet: 1000,
          billedAmountNet: 900,
        });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 180 },
      ]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(result.amountNet).toBe(100);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [
            expect.objectContaining({
              description: expect.stringMatching(/3\.00 h, capped at the maximum price$/),
              quantity: 1,
              unitPriceNet: 100,
            }),
          ],
        }),
      );
      expect(projectsRepository.incrementBilledAmountNet).toHaveBeenCalledWith('p1', 100);
    });

    it('bills the remaining fixed price by default', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        ...project,
        pricingModel: ProjectPricingModel.FIXED,
        priceLimitNet: 5000,
        billedAmountNet: 2000,
      });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 30 },
      ]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(result.amountNet).toBe(3000);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [
            expect.objectContaining({
              description: expect.stringMatching(/fixed price$/),
              quantity: 1,
              unitPriceNet: 3000,
            }),
          ],
        }),
      );
    });

    it('bills a fixed-price instalment and rejects one above the remainder', async () => {
      const fixedProject = {
        ...project,
        pricingModel: ProjectPricingModel.FIXED,
        priceLimitNet: 5000,
        billedAmountNet: 0,
      };

      projectsRepository.findByIdOrThrow.mockResolvedValue(fixedProject);
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 30 },
      ]);

      await expect(service.billUnbilledTime('p1', 'admin-1', { from, to, amountNet: 2500 })).resolves.toEqual(
        expect.objectContaining({ amountNet: 2500, invoiceId: 'inv-1' }),
      );
      await expect(service.billUnbilledTime('p1', 'admin-1', { from, to, amountNet: 5000.5 })).rejects.toThrow(
        /exceeds the remaining fixed price/,
      );
    });

    it('rejects a custom amount for hourly projects', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(project);
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 60 },
      ]);

      await expect(service.billUnbilledTime('p1', 'admin-1', { from, to, amountNet: 10 })).rejects.toThrow(
        BadRequestException,
      );
      expect(invoiceService.createDraft).not.toHaveBeenCalled();
    });

    it('covers entries without an invoice once the price limit is exhausted', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        ...project,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: 1000,
        billedAmountNet: 1000,
      });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 60 },
      ]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(result).toEqual({ invoiceId: null, billedMinutes: 60, amountNet: 0 });
      expect(timeEntriesRepository.markBilled).toHaveBeenCalledWith('p1', ['e1'], null, expect.any(Date));
      expect(invoiceService.createDraft).not.toHaveBeenCalled();
      expect(projectsRepository.incrementBilledAmountNet).not.toHaveBeenCalled();
      expect(projectBoardSummary.emitSummaryChanged).toHaveBeenCalled();
    });

    it('invoices only custom lines once the price limit is exhausted', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        ...project,
        pricingModel: ProjectPricingModel.FIXED,
        priceLimitNet: 1000,
        billedAmountNet: 1000,
      });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 60 },
      ]);

      const result = await service.billUnbilledTime('p1', 'admin-1', {
        from,
        to,
        lineItems: [{ description: 'Change request', quantity: 1, unitPriceNet: 250 }],
      });

      expect(result.amountNet).toBe(250);
      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [expect.objectContaining({ description: 'Change request', unitPriceNet: 250 })],
        }),
      );
      expect(projectsRepository.incrementBilledAmountNet).not.toHaveBeenCalled();
    });
  });
  describe('bill effort (travel)', () => {
    const travelProject = { ...project, travelPricePerKmNet: 0.5, travelPricePerHourNet: 40 };
    const trip = (id: string, km: number, minutes: number) => ({
      id,
      startedAt: new Date('2026-06-01T09:00:00Z'),
      endedAt: new Date(new Date('2026-06-01T09:00:00Z').getTime() + minutes * 60_000),
      distanceKm: km,
      durationMinutes: minutes,
      startAddress: 'Office',
      endAddress: 'Customer',
      purpose: 'Installation',
      businessPartner: 'ACME',
      licensePlate: 'M-AB 123',
      billedAt: null,
    });
    const issueMocks = (): void => {
      customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
      customerProfilesService.isProfileComplete.mockReturnValue(true);
      invoiceService.createDraft.mockResolvedValue({ id: 'draft-1' });
      invoiceIssuanceService.issueDraft.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        pdfStorageKey: 'sub-1/inv-1.pdf',
      });
      invoicesRepository.update.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        pdfStorageKey: 'sub-1/inv-1.pdf',
        effortReportStorageKey: 'sub-1/inv-1-effort-report.pdf',
      });
    };

    it('bills distance and driving time as separate lines next to the time line', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(travelProject);
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 60 },
      ]);
      projectsRepository.findUnbilledTripsInRangeForUpdate.mockResolvedValue([trip('t1', 100, 90), trip('t2', 20, 30)]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineInputs: [
            expect.objectContaining({ quantity: 1, unitPriceNet: 100 }),
            expect.objectContaining({ quantity: 120, unitPriceNet: 0.5 }),
            expect.objectContaining({ quantity: 2, unitPriceNet: 40 }),
          ],
        }),
      );
      // 100 (time) + 60 (120 km) + 80 (2 h driven)
      expect(result).toEqual(
        expect.objectContaining({
          amountNet: 240,
          billedTripCount: 2,
          travelKm: 120,
          travelMinutes: 120,
          travelAmountNet: 140,
        }),
      );
      expect(projectsRepository.markTripsBilled).toHaveBeenCalledWith(
        'p1',
        [
          { id: 't1', amountNet: 110 },
          { id: 't2', amountNet: 30 },
        ],
        'inv-1',
        expect.any(Date),
        0.5,
        40,
      );
      // Travel is not part of the time amount (cap / fixed price bookkeeping).
      expect(projectsRepository.incrementBilledAmountNet).toHaveBeenCalledWith('p1', 100);
      expect(notifications.publish).toHaveBeenCalledWith(
        'project.effort_billed',
        expect.objectContaining({ projectId: 'p1', travelAmountNet: 140 }),
        'u1',
      );
    });

    it('describes the travel lines in the invoice language', () => {
      const travel = buildProjectTravelLines(
        { ...travelProject, name: 'Rollout' } as never,
        [trip('t1', 100, 90)] as never,
        new Date('2026-06-01T00:00:00Z'),
        new Date('2026-06-30T00:00:00Z'),
        'de',
      );

      expect(travel.lines.map((line) => line.description)).toEqual([
        expect.stringMatching(/^Fahrtstrecke Rollout \(01\.06\.2026, .*\): 1 Fahrt, km$/),
        expect.stringMatching(/^Fahrtzeit Rollout \(01\.06\.2026, .*\): 1 Fahrt, gefahrene Stunden$/),
      ]);
    });

    it('bills travel only (no time entries) without touching the fixed price', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        ...travelProject,
        travelPricePerHourNet: null,
        pricingModel: ProjectPricingModel.FIXED,
        priceLimitNet: 5000,
        billedAmountNet: 0,
      });
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([]);
      projectsRepository.findUnbilledTripsInRangeForUpdate.mockResolvedValue([trip('t1', 40, 45)]);

      const result = await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(invoiceService.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({ lineInputs: [expect.objectContaining({ quantity: 40, unitPriceNet: 0.5 })] }),
      );
      expect(result.amountNet).toBe(20);
      expect(projectsRepository.incrementBilledAmountNet).not.toHaveBeenCalled();
    });

    it('skips trips when travel is excluded or the project charges no travel', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(travelProject);
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([
        { id: 'e1', durationMinutes: 60 },
      ]);

      await service.billUnbilledTime('p1', 'admin-1', { from, to, includeTravel: false });

      expect(projectsRepository.findUnbilledTripsInRangeForUpdate).not.toHaveBeenCalled();

      projectsRepository.findByIdOrThrow.mockResolvedValue(project);
      await service.billUnbilledTime('p1', 'admin-1', { from, to });

      expect(projectsRepository.findUnbilledTripsInRangeForUpdate).not.toHaveBeenCalled();
    });

    it('rejects when neither time entries nor trips are in range', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(travelProject);
      customerProfilesService.getByUserId.mockResolvedValue({ id: 'profile' });
      customerProfilesService.isProfileComplete.mockReturnValue(true);
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([]);

      await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(
        'No unbilled time entries or trips in range',
      );
    });

    it('voids the invoice when trips were billed concurrently', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(travelProject);
      issueMocks();
      timeEntriesRepository.findUnbilledByProjectInRangeForUpdate.mockResolvedValue([]);
      projectsRepository.findUnbilledTripsInRangeForUpdate.mockResolvedValue([trip('t1', 40, 45)]);
      projectsRepository.markTripsBilled.mockResolvedValue(0);

      await expect(service.billUnbilledTime('p1', 'admin-1', { from, to })).rejects.toThrow(ConflictException);
      expect(invoiceService.voidInvoice).toHaveBeenCalled();
    });

    it('extends the default range to unbilled trips', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(travelProject);
      timeEntriesRepository.findUnbilledTimeBounds.mockResolvedValue({
        from: new Date(from),
        to: new Date(to),
        entryCount: 1,
      });
      projectsRepository.unbilledTravelBounds.mockResolvedValue({
        from: new Date('2026-05-30T07:00:00Z'),
        to: new Date('2026-06-02T18:00:00Z'),
        count: 3,
      });

      await expect(service.getUnbilledTimeBounds('p1')).resolves.toEqual({
        from: new Date('2026-05-30T07:00:00Z'),
        to: new Date('2026-06-02T18:00:00Z'),
        entryCount: 1,
        tripCount: 3,
      });
    });
  });
});
