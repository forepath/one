import type { DataSource, EntityManager } from 'typeorm';

import { CostCenterDirection, CostCenterOrigin, CostCenterSourceType } from '../constants/cost-center.constants';

import { CostCenterLedgerService, convertToFunctional, type CostCenterBookingRow } from './cost-center-ledger.service';
import type { CostCenterResolverService } from './cost-center-resolver.service';

function manager(answers: Array<[RegExp, unknown]>) {
  return {
    query: jest.fn(async (sql: string) => {
      for (const [pattern, answer] of answers) {
        if (pattern.test(sql)) return answer;
      }

      return [];
    }),
  } as unknown as EntityManager;
}

describe('CostCenterLedgerService', () => {
  const resolver = {
    resolveInvoiceLines: jest.fn(async (_m, _t, _i, lines: Array<{ id: string }>) => {
      return new Map(
        lines.map((l, i) => [
          l.id,
          i === 0
            ? { costCenterId: 'cc-a', number: '100', origin: CostCenterOrigin.SERVICE_PLAN }
            : { costCenterId: null, number: null, origin: CostCenterOrigin.UNASSIGNED },
        ]),
      );
    }),
    resolveSupplierLines: jest.fn(async (_m, _t, _s, lines: Array<{ id: string }>) => {
      return new Map(
        lines.map((l) => [l.id, { costCenterId: 'cc-b', number: '200', origin: CostCenterOrigin.SUPPLIER }]),
      );
    }),
    resolveJournalLine: jest.fn(async () => ({
      costCenterId: 'cc-j',
      number: '300',
      origin: CostCenterOrigin.JOURNAL,
    })),
    tenantDefault: jest.fn(async () => null),
    resolveShipment: jest.fn(async () => ({
      costCenterId: 'cc-s',
      number: '400',
      origin: CostCenterOrigin.INVENTORY_ARTICLE,
    })),
  } as unknown as CostCenterResolverService;
  const ledger = new CostCenterLedgerService({} as DataSource, resolver);

  it('books issued invoice lines as income per line (zero lines skipped)', async () => {
    const m = manager([
      [
        /FROM billing_invoices i JOIN users/,
        [
          {
            id: 'inv',
            invoice_number: 'INV-1',
            user_id: 'u',
            currency: 'EUR',
            issued_at: new Date('2026-03-05T10:00:00Z'),
            tenant_id: 'acme',
          },
        ],
      ],
      [
        /FROM billing_invoice_line_items/,
        [
          { id: 'l1', description: 'Plan', line_net: '100.00' },
          { id: 'l2', description: 'Setup', line_net: '25.50' },
          { id: 'l3', description: 'Free', line_net: '0' },
        ],
      ],
    ]);
    const event = await ledger.bookInvoiceIssued(m, 'inv');

    expect(event?.tenantId).toBe('acme');
    expect(event?.rows.map((r) => [r.costCenterId, r.direction, r.amount, r.origin])).toEqual([
      ['cc-a', CostCenterDirection.INCOME, 100, CostCenterOrigin.SERVICE_PLAN],
      [null, CostCenterDirection.INCOME, 25.5, CostCenterOrigin.UNASSIGNED],
    ]);
  });

  it('splits credit notes along the invoice cost centers to the cent', async () => {
    const m = manager([
      [
        /FROM billing_invoice_credit_documents c/,
        [
          {
            id: 'cr',
            invoice_id: 'inv',
            document_number: 'CR-1',
            credit_net: '10.00',
            withdrawn_at: new Date('2026-03-10T00:00:00Z'),
            currency: 'EUR',
            user_id: 'u',
            tenant_id: 'acme',
          },
        ],
      ],
      [/FROM billing_cost_center_source_states WHERE/, [{ one: 1 }]],
      [
        /GROUP BY b.cost_center_id/,
        [
          { cost_center_id: 'cc-a', number: '100', amount: '200.00' },
          { cost_center_id: 'cc-b', number: '200', amount: '100.00' },
        ],
      ],
    ]);
    const event = await ledger.bookCreditDocument(m, 'cr');
    const rows = event?.rows ?? [];

    expect(rows.map((r) => [r.costCenterId, r.amount])).toEqual([
      ['cc-a', -6.67],
      ['cc-b', -3.33],
    ]);
    expect(
      rows.every(
        (r) => r.sourceType === CostCenterSourceType.CREDIT_DOCUMENT && r.origin === CostCenterOrigin.DOCUMENT,
      ),
    ).toBe(true);
  });

  it('always leaves stock purchases to cost of goods; fixed assets only with accounting', async () => {
    const lines = [
      {
        id: 's1',
        description: 'Rent',
        line_net: '500',
        cost_center_id: null,
        inventory_article_id: null,
        capitalize_as_asset: false,
      },
      {
        id: 's2',
        description: 'Laptop',
        line_net: '1500',
        cost_center_id: null,
        inventory_article_id: null,
        capitalize_as_asset: true,
      },
      {
        id: 's3',
        description: 'Stock',
        line_net: '80',
        cost_center_id: null,
        inventory_article_id: 'art',
        capitalize_as_asset: false,
      },
    ];
    const m = () =>
      manager([
        [
          /FROM billing_supplier_invoices s JOIN/,
          [
            {
              id: 'si',
              invoice_number: 'S-1',
              supplier_id: 'sup',
              currency: 'EUR',
              issue_date: '2026-03-02',
              issued_at: new Date(),
              tenant_id: 'acme',
            },
          ],
        ],
        [/FROM billing_supplier_invoice_line_items/, lines],
      ]);

    expect((await ledger.bookSupplierInvoiceIssued(m(), 'si', true))?.rows.map((r) => r.amount)).toEqual([500]);
    expect((await ledger.bookSupplierInvoiceIssued(m(), 'si', false))?.rows.map((r) => r.amount)).toEqual([500, 1500]);
    expect((await ledger.bookSupplierInvoiceIssued(m(), 'si', true))?.rows[0]).toMatchObject({
      direction: CostCenterDirection.EXPENSE,
      bookingDate: '2026-03-02',
      counterpartyType: 'supplier',
    });
  });

  it('takes over only P&L lines of journal entries with the right sign', async () => {
    const m = manager([
      [
        /FROM billing_accounting_journal_entries WHERE id/,
        [
          {
            id: 'e',
            tenant_id: 'acme',
            posting_date: '2026-03-31',
            document_number: null,
            description: 'Fees',
            source_type: 'bank_transaction',
          },
        ],
      ],
      [
        /FROM billing_accounting_journal_lines l/,
        [
          {
            id: 'x1',
            debit: '12.50',
            credit: null,
            cost_center: '300',
            description: 'Stripe fees',
            tenant_id: 'acme',
            type: 'expense',
          },
          {
            id: 'x2',
            debit: null,
            credit: '5.00',
            cost_center: null,
            description: 'Interest',
            tenant_id: 'acme',
            type: 'revenue',
          },
          {
            id: 'x3',
            debit: '1.00',
            credit: null,
            cost_center: null,
            description: 'Other tenant',
            tenant_id: 'other',
            type: 'expense',
          },
        ],
      ],
    ]);
    const event = await ledger.bookJournalEntry(m, 'e');

    expect(event?.rows.map((r) => [r.direction, r.amount])).toEqual([
      [CostCenterDirection.EXPENSE, 12.5],
      [CostCenterDirection.INCOME, 5],
    ]);
  });

  it('skips entity-wide journal entries', async () => {
    const m = manager([[/FROM billing_accounting_journal_entries WHERE id/, [{ id: 'e', tenant_id: null }]]]);

    await expect(ledger.bookJournalEntry(m, 'e')).resolves.toBeNull();
  });

  describe('shipment carrier cost', () => {
    const shipment = {
      id: 'shp',
      tenant_id: 'acme',
      shipment_number: 'SHP-2026-00001',
      carrier_cost_net: '12.40',
      carrier_cost_currency: 'EUR',
      carrier_cost_center_id: null,
      carrier_cost_revision: 2,
      updated_at: new Date('2026-12-09T10:00:00Z'),
      article_id: 'art',
      plan_id: null,
    };

    it('books the cost as an expense of the goods and reverses the previous revision', async () => {
      const m = manager([
        [/FROM billing_shipments s WHERE s.id/, [shipment]],
        [
          /FROM billing_cost_center_bookings WHERE source_type/,
          [
            {
              tenant_id: 'acme',
              cost_center_id: 'cc-old',
              direction: 'expense',
              amount: '10.00',
              currency: 'EUR',
              origin: 'inventory_article',
              description: 'Carrier cost SHP-2026-00001',
            },
          ],
        ],
      ]);
      const event = await ledger.bookShipmentCarrierCost(m, 'shp:2');

      expect(event?.bookingDate).toBe('2026-12-09');
      expect(event?.rows.map((r) => [r.sourceId, r.costCenterId, r.direction, r.amount])).toEqual([
        ['shp:2', 'cc-old', CostCenterDirection.EXPENSE, -10],
        ['shp:2', 'cc-s', CostCenterDirection.EXPENSE, 12.4],
      ]);
      expect(event?.rows[1]?.sourceType).toBe(CostCenterSourceType.SHIPMENT_CARRIER_COST);
      expect(resolver.resolveShipment).toHaveBeenCalledWith(
        m,
        'acme',
        null,
        { planId: null, articleId: 'art' },
        '2026-12-09',
      );
    });

    it('books nothing for a stale revision and only reverses a cleared cost', async () => {
      const stale = manager([[/FROM billing_shipments s WHERE s.id/, [shipment]]]);

      expect(await ledger.bookShipmentCarrierCost(stale, 'shp:1')).toBeNull();

      const cleared = manager([
        [/FROM billing_shipments s WHERE s.id/, [{ ...shipment, carrier_cost_net: null, carrier_cost_currency: null }]],
        [
          /FROM billing_cost_center_bookings WHERE source_type/,
          [
            {
              tenant_id: 'acme',
              cost_center_id: 'cc-s',
              direction: 'expense',
              amount: '12.40',
              currency: 'EUR',
              origin: 'line',
              description: 'x',
            },
          ],
        ],
      ]);
      const event = await ledger.bookShipmentCarrierCost(cleared, 'shp:2');

      expect(event?.rows.map((r) => r.amount)).toEqual([-12.4]);
    });
  });

  describe('functional currency', () => {
    const fx = {
      getRate: jest.fn(async (currency: string) => {
        if (currency === 'USD') return { rate: 1.08, rateDate: '2026-03-06', source: 'ecb' };

        throw new Error(`No exchange rate for ${currency}`);
      }),
    };
    const fxLedger = new CostCenterLedgerService({} as DataSource, resolver, undefined, fx as never);
    const base: CostCenterBookingRow = {
      tenantId: 't1',
      costCenterId: 'cc-a',
      bookingDate: '2026-03-07',
      direction: CostCenterDirection.INCOME,
      amount: 108,
      currency: 'EUR',
      sourceType: CostCenterSourceType.INVOICE,
      sourceId: 'inv',
      sourceEvent: 'issued',
      origin: CostCenterOrigin.SERVICE_PLAN,
      description: 'Line',
    };
    const inserted = (m: EntityManager) => {
      const [, values] = (m.query as jest.Mock).mock.calls.find(([sql]) => String(sql).includes('INSERT')) ?? [];

      return values as unknown[];
    };

    beforeEach(() => fx.getRate.mockClear());

    it('converts foreign-currency rows at the booking date and keeps the original amount and rate', async () => {
      const m = manager([]);

      await fxLedger.insertRows(m, [{ ...base, currency: 'usd' }]);

      expect(fx.getRate).toHaveBeenCalledWith('USD', '2026-03-07', m);
      // amount, currency, original amount, original currency, rate, rate date
      expect(inserted(m).slice(4, 10)).toEqual(['100.00', 'EUR', '108.00', 'USD', 1.08, '2026-03-06']);
    });

    it('stores functional-currency rows and already converted copies unchanged', async () => {
      const m = manager([]);

      await fxLedger.insertRows(m, [
        base,
        { ...base, amount: -100, currency: 'EUR', originalAmount: -108, originalCurrency: 'USD', fxRate: 1.08 },
      ]);

      expect(fx.getRate).not.toHaveBeenCalled();
      expect(inserted(m).slice(4, 10)).toEqual(['108.00', 'EUR', null, null, null, null]);
      expect(inserted(m).slice(29, 35)).toEqual(['-100.00', 'EUR', '-108.00', 'USD', 1.08, null]);
    });

    it('fails without a rate so the document stays unbooked (catch-up retries)', async () => {
      const m = manager([]);

      await expect(fxLedger.insertRows(m, [{ ...base, currency: 'JPY' }])).rejects.toThrow('JPY');
      expect(m.query).not.toHaveBeenCalled();
    });

    it('rounds sign-symmetrically to the cent', () => {
      expect(convertToFunctional(10, 3)).toBe(3.33);
      expect(convertToFunctional(-10, 3)).toBe(-3.33);
      expect(convertToFunctional(0.05, 1.08)).toBe(0.05);
    });
  });
});
