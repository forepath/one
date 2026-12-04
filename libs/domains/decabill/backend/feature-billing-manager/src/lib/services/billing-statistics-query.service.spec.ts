import { BillingStatisticsQueryService } from './billing-statistics-query.service';

describe('BillingStatisticsQueryService', () => {
  const invoicesRepository = {
    sumPaidGrossByPeriod: jest.fn(),
    countPaidInPeriod: jest.fn(),
    sumByPlanInPeriod: jest.fn(),
    sumByBuyerCountryInPeriod: jest.fn(),
    findUnconvertedBilledInPeriod: jest.fn(),
  };
  const fx = { functionalCurrency: jest.fn() };
  const service = new BillingStatisticsQueryService(invoicesRepository as never, fx as never);

  beforeEach(() => {
    jest.resetAllMocks();
    fx.functionalCurrency.mockReturnValue('CHF');
    invoicesRepository.findUnconvertedBilledInPeriod.mockResolvedValue([]);
  });

  it('converts into the functional currency and reports amounts without a rate', async () => {
    const from = new Date('2025-01-01');
    const to = new Date('2025-01-31');

    invoicesRepository.sumPaidGrossByPeriod.mockResolvedValue([{ period: '2025-01-01', totalGross: 90 }]);
    invoicesRepository.countPaidInPeriod.mockResolvedValue(2);
    invoicesRepository.findUnconvertedBilledInPeriod.mockResolvedValue([{ currency: 'USD', amount: 1200 }]);

    const result = await service.getSummary({ from, to, groupBy: 'day', userId: 'user-1' });

    expect(invoicesRepository.sumPaidGrossByPeriod).toHaveBeenCalledWith(from, to, 'day', 'CHF', 'user-1');
    expect(invoicesRepository.findUnconvertedBilledInPeriod).toHaveBeenCalledWith(from, to, 'CHF', 'user-1');
    expect(result.currency).toBe('CHF');
    expect(result.totalGross).toBe(90);
    expect(result.unconverted).toEqual([{ currency: 'USD', amount: 1200 }]);
  });

  it('getSummary returns series and totals', async () => {
    const from = new Date('2025-01-01');
    const to = new Date('2025-01-31');

    invoicesRepository.sumPaidGrossByPeriod.mockResolvedValue([
      { period: '2025-01-01', totalGross: 100 },
      { period: '2025-01-02', totalGross: 50 },
    ]);
    invoicesRepository.countPaidInPeriod.mockResolvedValue(3);

    const result = await service.getSummary({ from, to, groupBy: 'day' });

    expect(result.totalGross).toBe(150);
    expect(result.paidCount).toBe(3);
    expect(result.series).toHaveLength(31);
    expect(result.series.find((point) => point.period === '2025-01-01')).toEqual({
      period: '2025-01-01',
      totalGross: 100,
    });
    expect(result.series.find((point) => point.period === '2025-01-03')).toEqual({
      period: '2025-01-03',
      totalGross: 0,
    });
  });

  it('getByProduct returns plan breakdown', async () => {
    const from = new Date('2025-01-01');
    const to = new Date('2025-01-31');

    invoicesRepository.sumByPlanInPeriod.mockResolvedValue([
      { planId: 'plan-1', planName: 'Basic', totalGross: 200 },
      { planId: 'project:proj-1', planName: 'Client Project', totalGross: 150 },
      { planId: 'UNKNOWN', planName: 'Unknown', totalGross: 50 },
    ]);

    const result = await service.getByProduct({ from, to });

    expect(invoicesRepository.sumByPlanInPeriod).toHaveBeenCalledWith(from, to, 'CHF', undefined);
    expect(result.currency).toBe('CHF');
    expect(result.unconverted).toEqual([]);
    expect(result.totalGross).toBe(400);
    expect(result.items[0].planName).toBe('Basic');
    expect(result.items[1]).toEqual({ planId: 'project:proj-1', planName: 'Client Project', totalGross: 150 });
    expect(result.items[2]).toEqual({ planId: 'UNKNOWN', planName: 'Unknown', totalGross: 50 });
  });

  it('getByCountry returns buyer country breakdown', async () => {
    const from = new Date('2025-01-01');
    const to = new Date('2025-01-31');

    invoicesRepository.sumByBuyerCountryInPeriod.mockResolvedValue([
      { countryCode: 'DE', totalGross: 150 },
      { countryCode: 'UNKNOWN', totalGross: 50 },
    ]);

    const result = await service.getByCountry({ from, to });

    expect(result.totalGross).toBe(200);
    expect(result.items[0]).toEqual({ countryCode: 'DE', countryName: 'Germany', totalGross: 150 });
    expect(result.items[1]).toEqual({ countryCode: 'UNKNOWN', countryName: 'Unknown', totalGross: 50 });
  });
});
