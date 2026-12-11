import { BadRequestException, NotFoundException } from '@nestjs/common';

import { ProjectPricingModel } from '../entities/project.enums';

import { ProjectsAdminService } from './projects-admin.service';

describe('ProjectsAdminService', () => {
  const projectsRepository = {
    findAll: jest.fn(),
    findByIdOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    countBilledTimeEntries: jest.fn(),
    countUnbilledTimeEntries: jest.fn(),
    countIssuedInvoices: jest.fn(),
  };
  const projectsService = {
    mapResponse: jest.fn((p) => p),
    buildSummary: jest.fn(),
  };
  const usersRepository = {
    findByIdForTenant: jest.fn(),
  };
  const projectBillingService = {
    billUnbilledTime: jest.fn(),
    getUnbilledTimeBounds: jest.fn(),
  };
  const projectEffortReportService = {
    generateLivePdf: jest.fn(),
  };
  const billingNotificationPublisher = {
    publishProject: jest.fn(),
  };
  const billingSearchIndexService = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  let service: ProjectsAdminService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new ProjectsAdminService(
      projectsRepository as never,
      projectsService as never,
      usersRepository as never,
      projectBillingService as never,
      projectEffortReportService as never,
      billingNotificationPublisher as never,
      billingSearchIndexService as never,
    );
  });

  it('create requires tenant user via findByIdForTenant', async () => {
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await expect(service.create({ userId: 'missing', name: 'P', hourlyRateNet: 100 } as never)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('create persists optional targetHours', async () => {
    const created = { id: 'p1', targetHours: 40 };

    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'u1' });
    projectsRepository.create.mockResolvedValue(created);
    projectsService.mapResponse.mockReturnValue(created);

    await service.create({ userId: 'u1', name: 'P', hourlyRateNet: 100, targetHours: 40 } as never);

    expect(projectsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ targetHours: 40 }));
    expect(billingNotificationPublisher.publishProject).toHaveBeenCalledWith('project.created', created);
  });

  it('create stores null targetHours when omitted', async () => {
    const created = { id: 'p1', targetHours: null };

    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'u1' });
    projectsRepository.create.mockResolvedValue(created);
    projectsService.mapResponse.mockReturnValue(created);

    await service.create({ userId: 'u1', name: 'P', hourlyRateNet: 100 } as never);

    expect(projectsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ targetHours: null }));
  });

  it('update clears targetHours when null is sent', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
    projectsRepository.countBilledTimeEntries.mockResolvedValue(0);
    projectsRepository.update.mockResolvedValue({ id: 'p1', targetHours: null });
    projectsService.mapResponse.mockReturnValue({ id: 'p1', targetHours: null });

    await service.update('p1', { targetHours: null } as never);

    expect(projectsRepository.update).toHaveBeenCalledWith('p1', expect.objectContaining({ targetHours: null }));
  });

  it('update omits targetHours when undefined', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
    projectsRepository.countBilledTimeEntries.mockResolvedValue(0);
    projectsRepository.update.mockResolvedValue({ id: 'p1' });
    projectsService.mapResponse.mockReturnValue({ id: 'p1' });

    await service.update('p1', { name: 'Renamed' } as never);

    expect(projectsRepository.update).toHaveBeenCalledWith('p1', expect.objectContaining({ targetHours: undefined }));
  });

  describe('currency lock', () => {
    const project = { id: 'p1', userId: 'u1', hourlyRateNet: 100, currency: 'EUR', billedAmountNet: 0 };

    beforeEach(() => {
      projectsRepository.findByIdOrThrow.mockResolvedValue(project);
      projectsRepository.countBilledTimeEntries.mockResolvedValue(0);
      projectsRepository.countIssuedInvoices.mockResolvedValue(0);
      projectsRepository.update.mockResolvedValue({ id: 'p1' });
      projectsService.mapResponse.mockReturnValue({ id: 'p1' });
    });

    it('allows changing the currency before the first bill', async () => {
      await service.update('p1', { currency: 'USD' } as never);

      expect(projectsRepository.update).toHaveBeenCalledWith('p1', expect.objectContaining({ currency: 'USD' }));
    });

    it('accepts the unchanged currency after the first bill (edit form sends it back)', async () => {
      projectsRepository.countBilledTimeEntries.mockResolvedValue(3);

      await service.update('p1', { currency: 'eur', name: 'Renamed' } as never);

      expect(projectsRepository.update).toHaveBeenCalled();
    });

    it('rejects a currency change after billed time', async () => {
      projectsRepository.countBilledTimeEntries.mockResolvedValue(1);

      await expect(service.update('p1', { currency: 'USD' } as never)).rejects.toThrow(
        'Currency is locked after first bill',
      );
      expect(projectsRepository.update).not.toHaveBeenCalled();
    });

    it('rejects a currency change after an issued project invoice without time entries', async () => {
      projectsRepository.countIssuedInvoices.mockResolvedValue(1);

      await expect(service.update('p1', { currency: 'USD' } as never)).rejects.toThrow(BadRequestException);
    });

    it('rejects a currency change once an amount was billed', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({ ...project, billedAmountNet: 250 });

      await expect(service.update('p1', { currency: 'USD' } as never)).rejects.toThrow(BadRequestException);
    });
  });

  it('delete blocked when unbilled time entries exist', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1' });
    projectsRepository.countUnbilledTimeEntries.mockResolvedValue(2);

    await expect(service.delete('p1')).rejects.toThrow(BadRequestException);
  });

  it('update blocks userId change after billed time', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
    projectsRepository.countBilledTimeEntries.mockResolvedValue(1);

    await expect(service.update('p1', { userId: 'u2' })).rejects.toThrow(BadRequestException);
  });

  it('update blocks hourly rate change after first bill', async () => {
    projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
    projectsRepository.countBilledTimeEntries.mockResolvedValue(1);

    await expect(service.update('p1', { hourlyRateNet: 120 })).rejects.toThrow(BadRequestException);
  });

  it('billTime delegates dto to billing service', async () => {
    const dto = {
      from: '2026-06-01T08:00:00.000Z',
      to: '2026-06-01T17:00:00.000Z',
      lineItems: [{ description: 'Extra', quantity: 1, unitPriceNet: 10 }],
    };

    projectBillingService.billUnbilledTime.mockResolvedValue({ invoiceId: 'inv-1', billedMinutes: 60, amountNet: 110 });

    const result = await service.billTime('p1', 'admin-1', dto);

    expect(result.invoiceId).toBe('inv-1');
    expect(projectBillingService.billUnbilledTime).toHaveBeenCalledWith('p1', 'admin-1', dto);
  });

  it('getUnbilledTimeBounds delegates to billing service', async () => {
    const from = new Date('2026-06-01T08:00:00.000Z');
    const to = new Date('2026-06-01T17:00:00.000Z');

    projectBillingService.getUnbilledTimeBounds.mockResolvedValue({ from, to, entryCount: 2 });

    const bounds = await service.getUnbilledTimeBounds('p1');

    expect(bounds.entryCount).toBe(2);
  });

  it('generateEffortReport delegates to effort report service', async () => {
    const dto = {
      from: '2026-06-01T08:00:00.000Z',
      to: '2026-06-01T17:00:00.000Z',
      unbilledOnly: true,
    };
    const buffer = Buffer.from('pdf');

    projectEffortReportService.generateLivePdf.mockResolvedValue(buffer);

    await expect(service.generateEffortReport('p1', dto)).resolves.toBe(buffer);
    expect(projectEffortReportService.generateLivePdf).toHaveBeenCalledWith('p1', dto);
  });

  describe('pricing models', () => {
    beforeEach(() => {
      usersRepository.findByIdForTenant.mockResolvedValue({ id: 'u1' });
      projectsRepository.create.mockImplementation(async (dto) => ({ id: 'p1', ...dto }));
      projectsRepository.update.mockImplementation(async (id, dto) => ({ id, ...dto }));
    });

    it('create defaults to hourly without a price limit', async () => {
      await service.create({ userId: 'u1', name: 'P', hourlyRateNet: 100, priceLimitNet: 500 } as never);

      expect(projectsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ pricingModel: ProjectPricingModel.HOURLY, priceLimitNet: null }),
      );
    });

    it('create stores capped and fixed pricing with a limit', async () => {
      await service.create({
        userId: 'u1',
        name: 'P',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: 4800,
      } as never);

      expect(projectsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ pricingModel: ProjectPricingModel.CAPPED, priceLimitNet: 4800 }),
      );
    });

    it.each([ProjectPricingModel.CAPPED, ProjectPricingModel.FIXED])(
      'create rejects %s without a price limit',
      async (pricingModel) => {
        await expect(
          service.create({ userId: 'u1', name: 'P', hourlyRateNet: 100, pricingModel } as never),
        ).rejects.toThrow(BadRequestException);
        expect(projectsRepository.create).not.toHaveBeenCalled();
      },
    );

    it('update leaves pricing untouched when not sent', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(0);

      await service.update('p1', { name: 'Renamed' } as never);

      expect(projectsRepository.update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ pricingModel: undefined, priceLimitNet: undefined }),
      );
    });

    it('update switches to fixed before the first bill and keeps the stored limit when only the model changes', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: '3000.0000',
      });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(0);

      await service.update('p1', { pricingModel: ProjectPricingModel.FIXED } as never);

      expect(projectsRepository.update).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ pricingModel: ProjectPricingModel.FIXED, priceLimitNet: 3000 }),
      );
    });

    it('update rejects capped pricing without a limit', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(0);

      await expect(service.update('p1', { pricingModel: ProjectPricingModel.CAPPED } as never)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('update locks the pricing model after the first bill', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.HOURLY,
        priceLimitNet: null,
        billedAmountNet: 200,
      });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(1);

      await expect(
        service.update('p1', { pricingModel: ProjectPricingModel.CAPPED, priceLimitNet: 1000 } as never),
      ).rejects.toThrow(/Pricing model is locked/);
    });

    it('update allows raising the limit after the first bill but not below the billed amount', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: '1000.0000',
        billedAmountNet: '800.0000',
      });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(1);

      await service.update('p1', {
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: 1500,
      } as never);

      expect(projectsRepository.update).toHaveBeenCalledWith('p1', expect.objectContaining({ priceLimitNet: 1500 }));

      await expect(
        service.update('p1', { pricingModel: ProjectPricingModel.CAPPED, priceLimitNet: 700 } as never),
      ).rejects.toThrow(/cannot be lower than the already billed amount/);
    });

    it('update never writes the billed amount counter', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1', hourlyRateNet: 100 });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(0);

      await service.update('p1', { name: 'X', billedAmountNet: 0 } as never);

      expect(projectsRepository.update.mock.calls[0][1]).not.toHaveProperty('billedAmountNet');
    });
  });

  describe('rates in other currencies', () => {
    const catalogPrices = {
      validatePrice: jest.fn(),
      replaceAll: jest.fn(),
      delete: jest.fn(),
      deleteForTarget: jest.fn(),
    };
    const billingTerms = { ratePrices: jest.fn(), ratePricesMany: jest.fn() };
    const customerCurrency = { resolve: jest.fn() };
    let withRates: ProjectsAdminService;

    beforeEach(() => {
      catalogPrices.validatePrice.mockImplementation((_t: string, currency: string, amount: number, base: string) => {
        if (currency.toUpperCase() === base) throw new BadRequestException('base');

        return { currency: currency.toUpperCase(), amount };
      });
      catalogPrices.delete.mockResolvedValue(undefined);
      billingTerms.ratePrices.mockResolvedValue({
        project_hourly_rate: [{ currency: 'USD', amount: 120 }],
        project_travel_km: [],
        project_travel_hour: [],
      });
      projectsService.mapResponse.mockImplementation((p) => p);
      withRates = new ProjectsAdminService(
        projectsRepository as never,
        projectsService as never,
        usersRepository as never,
        projectBillingService as never,
        projectEffortReportService as never,
        billingNotificationPublisher as never,
        billingSearchIndexService as never,
        undefined,
        catalogPrices as never,
        billingTerms as never,
        customerCurrency as never,
      );
    });

    it('creates the project in the customer currency by default and stores the explicit rates', async () => {
      usersRepository.findByIdForTenant.mockResolvedValue({ id: 'u1' });
      customerCurrency.resolve.mockResolvedValue('CHF');
      projectsRepository.create.mockImplementation(async (p) => ({ id: 'p1', ...p }));

      const created = await withRates.create({
        userId: 'u1',
        name: 'P',
        hourlyRateNet: 100,
        hourlyRatePrices: [{ currency: 'eur', amount: 105 }],
      } as never);

      expect(projectsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ currency: 'CHF' }));
      expect(catalogPrices.replaceAll).toHaveBeenCalledWith(
        'project_hourly_rate',
        'p1',
        [{ currency: 'eur', amount: 105 }],
        undefined,
        'CHF',
      );
      // Travel prices without a base price never keep explicit rates.
      expect(catalogPrices.replaceAll).toHaveBeenCalledWith('project_travel_km', 'p1', [], undefined, 'CHF');
      expect(created).toMatchObject({ hourlyRatePrices: [{ currency: 'USD', amount: 120 }] });
    });

    it('rejects an explicit rate in the base currency and duplicates', async () => {
      usersRepository.findByIdForTenant.mockResolvedValue({ id: 'u1' });

      await expect(
        withRates.create({
          userId: 'u1',
          name: 'P',
          hourlyRateNet: 100,
          currency: 'EUR',
          hourlyRatePrices: [{ currency: 'EUR', amount: 1 }],
        } as never),
      ).rejects.toThrow(BadRequestException);
      await expect(
        withRates.create({
          userId: 'u1',
          name: 'P',
          hourlyRateNet: 100,
          currency: 'EUR',
          hourlyRatePrices: [
            { currency: 'USD', amount: 1 },
            { currency: 'usd', amount: 2 },
          ],
        } as never),
      ).rejects.toThrow('Currency USD is listed more than once');
      expect(projectsRepository.create).not.toHaveBeenCalled();
    });

    it('locks changed hourly rates after the first bill but accepts the unchanged ones', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        currency: 'EUR',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.HOURLY,
      });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(2);
      projectsRepository.update.mockImplementation(async (id, p) => ({ id, ...p }));

      await expect(
        withRates.update('p1', { hourlyRatePrices: [{ currency: 'USD', amount: 130 }] } as never),
      ).rejects.toThrow('Hourly rate is locked after first bill');
      await expect(
        withRates.update('p1', { hourlyRatePrices: [{ currency: 'usd', amount: 120 }] } as never),
      ).resolves.toBeDefined();
    });

    it('compares a new price limit with the billed amount at the frozen rate', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        currency: 'EUR',
        hourlyRateNet: 100,
        pricingModel: ProjectPricingModel.CAPPED,
        priceLimitNet: 2000,
        // 1,100 USD billed at 1.1 USD per EUR = 1,000 EUR
        billedAmountNet: 1100,
        billingCurrency: 'USD',
        billingFxRate: '1.10000000',
      });
      projectsRepository.countBilledTimeEntries.mockResolvedValue(1);
      projectsRepository.update.mockImplementation(async (id, p) => ({ id, ...p }));

      await expect(withRates.update('p1', { priceLimitNet: 900 } as never)).rejects.toThrow(
        'Price limit cannot be lower than the already billed amount',
      );
      await expect(withRates.update('p1', { priceLimitNet: 1000 } as never)).resolves.toBeDefined();
    });

    it('removes the explicit rates with the project', async () => {
      projectsRepository.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1' });
      projectsRepository.countUnbilledTimeEntries.mockResolvedValue(0);

      await withRates.delete('p1');

      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('project_hourly_rate', 'p1');
      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('project_travel_km', 'p1');
      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('project_travel_hour', 'p1');
    });
  });
});
