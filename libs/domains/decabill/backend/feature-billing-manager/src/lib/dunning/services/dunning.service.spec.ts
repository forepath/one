import { EurLimitService } from '../../services/eur-limit.service';
import { DEFAULT_DUNNING_LEVELS } from '../constants/dunning.constants';

import { DunningService } from './dunning.service';

/** Currency handling of the EUR limits / charges (the notice flow itself is covered by the e2e runs). */
describe('DunningService EUR limits and charges', () => {
  const fx = { findRate: jest.fn() };
  const build = (withLimits = true): DunningService =>
    new (DunningService as unknown as new (...args: unknown[]) => DunningService)(
      ...Array.from({ length: 18 }, () => ({})),
      undefined,
      withLimits ? new EurLimitService(fx as never) : undefined,
    );
  const helpers = (service: DunningService) =>
    service as unknown as {
      balanceInEur(invoice: { balanceDue: number; currency: string }): Promise<number>;
      eurChargeIn(
        eurAmount: number,
        invoice: { id: string; currency: string },
        noticeDate: string,
        manager: unknown,
        label: string,
      ): Promise<number>;
    };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('compares EUR balances with DUNNING_MIN_AMOUNT as they are', async () => {
    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'EUR' })).resolves.toBe(25);
    expect(fx.findRate).not.toHaveBeenCalled();
  });

  it("converts foreign-currency balances to EUR at today's rate for DUNNING_MIN_AMOUNT", async () => {
    fx.findRate.mockResolvedValue({ rate: 1.25, rateDate: '2026-12-01', source: 'ecb' });

    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'USD' })).resolves.toBe(20);
  });

  it('compares unconverted when no rate exists (dunning is not skipped)', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(helpers(build()).balanceInEur({ balanceDue: 25, currency: 'USD' })).resolves.toBe(25);
  });

  it('charges EUR fees unchanged on EUR invoices', async () => {
    await expect(
      helpers(build()).eurChargeIn(40, { id: 'i', currency: 'EUR' }, '2026-12-01', {}, 'flat fee'),
    ).resolves.toBe(40);
  });

  it('converts the EUR flat fee into the invoice currency at the notice date', async () => {
    fx.findRate.mockResolvedValue({ rate: 1.0836, rateDate: '2026-11-30', source: 'ecb' });
    const manager = {};

    await expect(
      helpers(build()).eurChargeIn(40, { id: 'i', currency: 'USD' }, '2026-12-01', manager, 'flat fee'),
    ).resolves.toBe(43.34);
    expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-12-01', 'EUR', manager);
  });

  it('leaves a EUR charge out when the invoice currency has no rate', async () => {
    fx.findRate.mockResolvedValue(null);

    await expect(
      helpers(build()).eurChargeIn(5, { id: 'i', currency: 'USD' }, '2026-12-01', {}, 'cost reimbursement'),
    ).resolves.toBe(0);
    await expect(
      helpers(build(false)).eurChargeIn(5, { id: 'i', currency: 'USD' }, '2026-12-01', {}, 'cost reimbursement'),
    ).resolves.toBe(0);
  });
});

/** The notice is issued in the customer's language: level texts in that language, the language frozen on the notice. */
describe('DunningService notice language', () => {
  const invoice = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    currency: 'EUR',
    balanceDue: 100,
    status: 'overdue',
  };
  const levels = {
    getLevels: jest.fn(async () => DEFAULT_DUNNING_LEVELS.map((level) => ({ ...level }))),
  };
  const config = {
    getDunningConfig: jest.fn(() => ({ interest: { rule: 'off' }, flatFeeBusiness: false })),
    getCollectionConfig: jest.fn(() => ({ graceDays: 0 })),
  };
  const lockedCase = () => ({
    id: 'case-1',
    status: 'active',
    level: 0,
    nextActionOn: null,
    defaultSince: null,
    chargesWaivedAt: null,
    feesTotal: 0,
    flatFeeApplied: false,
    customerType: 'consumer',
  });
  const store = {
    lockInvoiceAndCase: jest.fn(async () => lockedCase()),
    save: jest.fn(async (dunningCase: unknown) => dunningCase),
  };
  const manager = { getRepository: () => ({ findOneOrFail: async () => invoice }) };
  const dataSource = { transaction: jest.fn(async (work: (m: unknown) => unknown) => await work(manager)) };
  const notices = {
    create: jest.fn((input: Record<string, unknown>) => ({ id: 'notice-1', ...input })),
    save: jest.fn(async (notice: unknown) => notice),
    findById: jest.fn(async () => null),
  };
  const outputLanguage = { forCustomer: jest.fn() };
  const build = (): DunningService =>
    new (DunningService as unknown as new (...args: unknown[]) => DunningService)(
      dataSource,
      config,
      levels,
      { compute: () => ({ interest: 0, open: 0, calculation: { segments: [] } }) },
      {},
      notices,
      { next: async () => ({ number: 'DUN-2026-1', numberScope: '2026' }) },
      { findByIdOrThrow: async () => invoice },
      {},
      { listForDocument: async () => [] },
      { ensureNoticePdf: jest.fn() },
      { spoolDunningNotice: jest.fn() },
      { publish: jest.fn() },
      { publish: jest.fn() },
      { log: jest.fn() },
      {},
      store,
      undefined,
      undefined,
      undefined,
      outputLanguage,
    );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  async function issue(language: 'en' | 'de') {
    outputLanguage.forCustomer.mockResolvedValue(language);
    const service = build();

    jest.spyOn(service as never, 'evaluateSuspension').mockResolvedValue(undefined as never);

    return await service.issueNextNotice('inv-1', { channel: 'none' });
  }

  it('freezes the German texts and language for a German-speaking customer', async () => {
    const notice = await issue('de');

    expect(outputLanguage.forCustomer).toHaveBeenCalledWith('user-1');
    expect(notice).toEqual(
      expect.objectContaining({
        language: 'de',
        levelName: 'Zahlungserinnerung',
        introText: expect.stringContaining('Zahlungseingang'),
        closingText: expect.stringContaining('gegenstandslos'),
      }),
    );
  });

  it('keeps the plain texts for English', async () => {
    const notice = await issue('en');

    expect(notice).toEqual(
      expect.objectContaining({
        language: 'en',
        levelName: 'Payment reminder',
        introText: DEFAULT_DUNNING_LEVELS[0].introText,
      }),
    );
  });
});
