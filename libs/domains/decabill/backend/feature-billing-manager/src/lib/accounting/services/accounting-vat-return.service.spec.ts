import { TaxCodeKind } from '@forepath/decabill/backend/util-contributor-host';

import { GERMAN_PROFILE } from '../testing/germany.testing';

import { AccountingVatReturnService } from './accounting-vat-return.service';

describe('AccountingVatReturnService', () => {
  const config = { getConfig: jest.fn(() => ({ profile: GERMAN_PROFILE, vatBasis: 'invoice' })) };
  const dataSource = { query: jest.fn() };
  const service = new AccountingVatReturnService(
    dataSource as never,
    config as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const ustva = GERMAN_PROFILE.vatReturns.find((r) => r.key === 'DE-USTVA')!;
  const box = (
    kind: TaxCodeKind,
    role: string,
    amount: number,
    boxes: Partial<Record<'base_box' | 'tax_box' | 'reverse_tax_box', string>>,
    extra = {},
  ) => ({
    kind,
    tax_role: role,
    base_box: null,
    tax_box: null,
    reverse_tax_box: null,
    ec_sales_list: false,
    oss: false,
    eu_country: null,
    eu_vat_id: null,
    tax_rate: '19',
    amount: String(amount),
    ...boxes,
    ...extra,
  });

  it('computes UStVA boxes with correct signs and the payable result (Kz 83)', async () => {
    dataSource.query.mockResolvedValue([
      // Revenue 1000.99 (credit → negative debit−credit), output VAT 190.19
      box(TaxCodeKind.OUTPUT, 'base', -1000.99, { base_box: '81', tax_box: '81T' }),
      box(TaxCodeKind.OUTPUT, 'tax', -190.19, { base_box: '81', tax_box: '81T' }),
      // EU B2B services (Kz 21) and input VAT (Kz 66)
      box(
        TaxCodeKind.EXEMPT,
        'base',
        -500,
        { base_box: '21' },
        { ec_sales_list: true, eu_vat_id: 'FR123', eu_country: 'FR' },
      ),
      box(TaxCodeKind.INPUT, 'tax', 38, { tax_box: '66' }),
      // § 13b: base 200, output 38 (credit), input 38 (debit)
      box(TaxCodeKind.REVERSE_CHARGE, 'base', 200, { base_box: '46', tax_box: '47', reverse_tax_box: '67' }),
      box(TaxCodeKind.REVERSE_CHARGE, 'tax', -38, { base_box: '46', tax_box: '47', reverse_tax_box: '67' }),
      box(TaxCodeKind.REVERSE_CHARGE, 'reverse_tax', 38, { base_box: '46', tax_box: '47', reverse_tax_box: '67' }),
      // OSS lines never go into the UStVA
      box(TaxCodeKind.OUTPUT, 'base', -300, {}, { oss: true, eu_country: 'AT' }),
    ]);

    const { figures } = await service.calculate(ustva, '2026-01-01', '2026-01-31', { '39': 0 });

    expect(figures['81']).toBe(1000);
    expect(figures['81T']).toBe(190.19);
    expect(figures['21']).toBe(500);
    expect(figures['46']).toBe(200);
    expect(figures['47']).toBe(38);
    expect(figures['67']).toBe(38);
    expect(figures['66']).toBe(38);
    expect(figures['83']).toBe(152.19);
  });

  it('builds the EC sales list per customer VAT id and the OSS return per country and rate', async () => {
    dataSource.query.mockResolvedValue([
      box(
        TaxCodeKind.EXEMPT,
        'base',
        -500,
        { base_box: '21' },
        { ec_sales_list: true, eu_vat_id: 'FR123', eu_country: 'FR' },
      ),
      box(
        TaxCodeKind.EXEMPT,
        'base',
        -250.6,
        { base_box: '21' },
        { ec_sales_list: true, eu_vat_id: 'FR123', eu_country: 'FR' },
      ),
      box(TaxCodeKind.OUTPUT, 'base', -100, {}, { oss: true, eu_country: 'AT', tax_rate: '20' }),
      box(TaxCodeKind.OUTPUT, 'tax', -20, {}, { oss: true, eu_country: 'AT', tax_rate: '20' }),
    ]);

    const zm = await service.calculate(
      GERMAN_PROFILE.vatReturns.find((r) => r.key === 'DE-ZM')!,
      '2026-01-01',
      '2026-03-31',
      {},
    );
    const oss = await service.calculate(
      GERMAN_PROFILE.vatReturns.find((r) => r.key === 'EU-OSS')!,
      '2026-01-01',
      '2026-03-31',
      {},
    );

    expect(zm.details).toEqual([{ vatId: 'FR123', country: 'FR', amount: 751, type: 'S' }]);
    expect(oss.details).toEqual([{ country: 'AT', rate: 20, base: 100, tax: 20 }]);
    expect(oss.figures['tax']).toBe(20);
  });

  it('evaluates +/- formulas over boxes', () => {
    expect(service.evaluate('81T + 86T - 66 - 39', { '81T': 100, '86T': 7.5, '66': 20.25, '39': 1 })).toBe(86.25);
  });

  it('resolves computed boxes regardless of their order and rejects circular formulas', () => {
    // 105 references 103 / 104, which are defined after it; numeric box ids must not be read as literals.
    const def = {
      key: 'LU-TEST',
      boxes: [
        { box: '105', kind: 'computed', formula: '103 - 104' },
        { box: '103', kind: 'computed', formula: '046 + 056' },
        { box: '104', kind: 'computed', formula: '093' },
        { box: '046', kind: 'base' },
        { box: '056', kind: 'tax' },
        { box: '093', kind: 'tax' },
      ],
    } as never;
    const figures: Record<string, number> = { '046': 170, '056': 30, '093': 50.5 };

    service.resolveComputedBoxes(def, figures);

    expect(figures).toEqual(expect.objectContaining({ '103': 200, '104': 50.5, '105': 149.5 }));

    const circular = {
      key: 'X',
      boxes: [
        { box: 'A', kind: 'computed', formula: 'B + 1' },
        { box: 'B', kind: 'computed', formula: 'A' },
      ],
    } as never;

    expect(() => service.resolveComputedBoxes(circular, {})).toThrow(/Circular VAT box formula/);
  });

  it('derives month / quarter / year periods', () => {
    expect(service.periodBounds('quarter', '2026-11-20')).toEqual({ start: '2026-10-01', end: '2026-12-31' });
    expect(service.periodBounds('month', '2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });

  describe('VAT currency', () => {
    const rows = new Map<string, Record<string, unknown>>();
    const repo = {
      findOne: jest.fn(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null),
      update: jest.fn(async (id: string, patch: Record<string, unknown>) =>
        rows.set(id, { ...rows.get(id), ...patch }),
      ),
    };
    const journal = { post: jest.fn(async () => ({ entry: { id: 'je-pay' } })) };
    const fx = {
      convert: jest.fn(async (amount: number) => ({
        rate: 0.8,
        functionalAmount: Math.round((amount / 0.8) * 100) / 100,
        rateDate: '2026-02-10',
        source: 'ecb',
      })),
    };
    const charts = { requireAccountByRole: jest.fn(async (_chart: string, role: string) => ({ id: `acc-${role}` })) };
    const fiscalYears = { resolvePostingTarget: jest.fn(async () => ({ fiscalYear: { chartId: 'chart-1' } })) };
    const query = jest.fn();
    const ds = {
      query,
      getRepository: () => repo,
      transaction: jest.fn(async (work: (m: unknown) => unknown) => await work({ marker: 'manager' })),
    };
    const make = (cfg: Record<string, unknown>) =>
      new AccountingVatReturnService(
        ds as never,
        { getConfig: () => ({ profile: GERMAN_PROFILE, vatBasis: 'invoice', ...cfg }) } as never,
        fiscalYears as never,
        journal as never,
        charts as never,
        fx as never,
      );

    beforeEach(() => {
      rows.clear();
      jest.clearAllMocks();
      query.mockResolvedValue([]);
    });

    it('keeps the original statements when the functional currency is the VAT currency', async () => {
      await make({ functionalCurrency: 'EUR', vatCurrency: 'EUR' }).calculate(ustva, '2026-01-01', '2026-01-31', {});
      await make({ functionalCurrency: 'EUR', vatCurrency: 'EUR', vatBasis: 'payment' }).calculate(
        ustva,
        '2026-01-01',
        '2026-01-31',
        {},
      );

      for (const [sql, params] of query.mock.calls as Array<[string, unknown[]]>) {
        expect(sql).not.toContain('billing_fx_convert');
        expect(sql).not.toContain('missing_dates');
        expect(params).toEqual(['2026-01-01', '2026-01-31']);
      }

      expect((query.mock.calls as Array<[string]>).some(([sql]) => sql.includes('GROUP BY l.open_item_id\n'))).toBe(
        true,
      );
    });

    it('converts every line into the VAT currency at its posting date (payment basis: per payment date)', async () => {
      query.mockResolvedValue([
        box(TaxCodeKind.OUTPUT, 'base', -1000, { base_box: '81', tax_box: '81T' }, { missing_dates: null }),
        box(TaxCodeKind.OUTPUT, 'tax', -190, { base_box: '81', tax_box: '81T' }, { missing_dates: null }),
      ]);

      const service = make({ functionalCurrency: 'USD', vatCurrency: 'EUR' });
      const { figures } = await service.calculate(ustva, '2026-01-01', '2026-01-31', {});

      expect(figures['81']).toBe(1000);
      expect(figures['81T']).toBe(190);

      const [sql, params] = query.mock.calls[0] as [string, unknown[]];

      expect(params).toEqual(['2026-01-01', '2026-01-31', 'USD', 'EUR']);
      expect(sql).toContain('billing_fx_convert(l.debit - l.credit, $3, $4, e.posting_date)');
      // Lines of documents in the VAT currency keep their original amount.
      expect(sql).toContain('UPPER(l.original_currency) = $4');

      query.mockClear();
      await make({ functionalCurrency: 'USD', vatCurrency: 'EUR', vatBasis: 'payment' }).calculate(
        ustva,
        '2026-01-01',
        '2026-01-31',
        {},
      );

      const output = (query.mock.calls as Array<[string, unknown[]]>).find(([q]) => q.includes('WITH paid AS'))!;

      expect(output[0]).toContain('GROUP BY l.open_item_id, e.posting_date');
      expect(output[0]).toContain('billing_fx_convert(l.debit - l.credit, $3, $4, paid.paid_on)');
      expect(output[1]).toEqual(['2026-01-01', '2026-01-31', 'USD', 'EUR']);
    });

    it('fails with the dates that lack a rate instead of computing false figures', async () => {
      query.mockResolvedValue([
        box(TaxCodeKind.OUTPUT, 'base', -1000, { base_box: '81' }, { missing_dates: '2026-01-05,2026-01-03' }),
        box(TaxCodeKind.INPUT, 'tax', 38, { tax_box: '66' }, { missing_dates: '2026-01-03' }),
      ]);

      await expect(
        make({ functionalCurrency: 'CHF', vatCurrency: 'EUR' }).calculate(ustva, '2026-01-01', '2026-01-31', {}),
      ).rejects.toThrow(/filed in EUR but the books are kept in CHF: .* for 2026-01-03, 2026-01-05\./);
    });

    it('stores and shows the currency of a return (legacy rows: functional currency)', async () => {
      rows.set('r-1', { id: 'r-1', definitionKey: 'DE-USTVA', figures: { '81': 10 }, details: [], currency: null });
      rows.set('r-2', { id: 'r-2', definitionKey: 'DE-USTVA', figures: { '81': 10 }, details: [], currency: 'EUR' });

      const service = make({ functionalCurrency: 'USD', vatCurrency: 'EUR' });

      expect((await service.get('r-1')).currency).toBe('USD');

      const legacyCsv = (await service.csvFile('r-1')).content.toString('utf8');
      const convertedCsv = (await service.csvFile('r-2')).content.toString('utf8');

      expect(legacyCsv.split('\r\n')[0]).toBe('\uFEFFbox;label;amount');
      expect(convertedCsv.split('\r\n')[0]).toBe('\uFEFFbox;label;amount;currency');
      expect(convertedCsv).toContain('"81";');
      expect(convertedCsv.split('\r\n').find((line) => line.startsWith('"81"'))).toMatch(/;"10";"EUR"$/);
    });

    it('books a payment in the VAT currency at the payment date rate in the functional currency', async () => {
      rows.set('r-1', {
        id: 'r-1',
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        status: 'submitted',
        resultAmount: '100.00',
        currency: 'EUR',
      });

      await make({ functionalCurrency: 'USD', vatCurrency: 'EUR' }).recordPayment('r-1', { date: '2026-02-10' }, 'u-1');

      expect(fx.convert).toHaveBeenCalledWith(100, 'EUR', '2026-02-10', { marker: 'manager' });

      const input = (journal.post.mock.calls[0] as unknown[])[0] as Record<string, unknown> & {
        lines: Array<Record<string, unknown>>;
      };

      expect(input).toEqual(expect.objectContaining({ currency: 'EUR', fxRate: 0.8 }));
      expect(input.lines).toEqual([
        expect.objectContaining({ debit: 125, originalAmount: 100, originalCurrency: 'EUR' }),
        expect.objectContaining({ credit: 125, originalAmount: -100, originalCurrency: 'EUR' }),
      ]);
    });

    it.each([
      // Liability 130.00 USD as booked; paying 100 EUR costs 125.00 USD: 5.00 gain.
      ['gain', '130.00', { accountId: 'acc-fx_gain', credit: 5 }],
      // Liability 120.00 USD as booked; paying costs 125.00 USD: 5.00 loss.
      ['loss', '120.00', { accountId: 'acc-fx_loss', debit: 5 }],
    ])('clears the return on full payment and books the exchange %s', async (_kind, functional, fxLine) => {
      rows.set('r-1', {
        id: 'r-1',
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        status: 'submitted',
        resultAmount: '100.00',
        functionalResultAmount: functional,
        currency: 'EUR',
      });

      await make({ functionalCurrency: 'USD', vatCurrency: 'EUR' }).recordPayment('r-1', { date: '2026-02-10' }, 'u-1');

      const input = (journal.post.mock.calls[0] as unknown[])[0] as { lines: Array<Record<string, unknown>> };

      expect(input.lines).toEqual([
        expect.objectContaining({ accountId: 'acc-vat_prepayments', debit: Number(functional), originalAmount: 100 }),
        expect.objectContaining({ accountId: 'acc-bank', credit: 125, originalAmount: -100 }),
        fxLine,
      ]);
    });

    it('books no exchange difference for a partial payment', async () => {
      rows.set('r-1', {
        id: 'r-1',
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        status: 'submitted',
        resultAmount: '100.00',
        functionalResultAmount: '130.00',
        currency: 'EUR',
      });

      await make({ functionalCurrency: 'USD', vatCurrency: 'EUR' }).recordPayment(
        'r-1',
        { date: '2026-02-10', amount: 80 },
        'u-1',
      );

      const input = (journal.post.mock.calls[0] as unknown[])[0] as { lines: Array<Record<string, unknown>> };

      expect(input.lines).toHaveLength(2);
      expect(input.lines[0]).toEqual(expect.objectContaining({ debit: 100 }));
    });

    it('stores the functional result of a converted return (none for the same currency)', async () => {
      const save = jest.fn(async (row: Record<string, unknown>) => row);
      const computeRepo = { ...repo, findOne: jest.fn(async () => null), create: (x: unknown) => x, save };
      const computeDs = { ...ds, getRepository: () => computeRepo };
      const build = (cfg: Record<string, unknown>) =>
        new AccountingVatReturnService(
          computeDs as never,
          {
            getConfig: () => ({ profile: GERMAN_PROFILE, vatBasis: 'invoice', ...cfg }),
            isFeatureAvailable: () => true,
          } as never,
          fiscalYears as never,
          journal as never,
          charts as never,
          { findRate: jest.fn(async () => ({ rate: 0.8 })) } as never,
        );

      // Converted (EUR) and functional (USD) figures: the statements differ by their parameters.
      query.mockImplementation(async (_sql: string, params: unknown[]) =>
        params.length === 4
          ? [box(TaxCodeKind.OUTPUT, 'tax', -100, { tax_box: '81T' }, { missing_dates: null })]
          : [box(TaxCodeKind.OUTPUT, 'tax', -125, { tax_box: '81T' })],
      );

      const converted = await build({ functionalCurrency: 'USD', vatCurrency: 'EUR' }).compute({
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        manualValues: { '39': 8 },
      });

      expect(converted.resultAmount).toBe(92);
      // 125 USD booked VAT minus the special prepayment 8 EUR at 0.8 EUR per USD (10 USD).
      expect(converted.functionalResultAmount).toBe(115);

      const same = await build({ functionalCurrency: 'EUR', vatCurrency: 'EUR' }).compute({
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
      });

      expect(same.functionalResultAmount).toBeNull();
    });

    it('books a payment in the functional currency as before', async () => {
      rows.set('r-1', {
        id: 'r-1',
        definitionKey: 'DE-USTVA',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        status: 'submitted',
        resultAmount: '100.00',
        currency: null,
      });

      await make({ functionalCurrency: 'EUR', vatCurrency: 'EUR' }).recordPayment('r-1', { date: '2026-02-10' }, 'u-1');

      const input = (journal.post.mock.calls[0] as unknown[])[0] as Record<string, unknown> & {
        lines: Array<Record<string, unknown>>;
      };

      expect(fx.convert).not.toHaveBeenCalled();
      expect(input).not.toHaveProperty('fxRate');
      expect(input.lines).toEqual([
        { accountId: 'acc-vat_prepayments', debit: 100 },
        { accountId: 'acc-bank', credit: 100 },
      ]);
    });
  });
});
