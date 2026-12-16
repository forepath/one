import { BadRequestException } from '@nestjs/common';

import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { AccountingBankTransactionEntity } from '../entities/accounting-bank-transaction.entity';
import { AccountingFinancialAccountEntity } from '../entities/accounting-financial-account.entity';
import { AccountingJournalEntryEntity } from '../entities/accounting-journal-entry.entity';
import { AccountingMatchRuleEntity } from '../entities/accounting-match-rule.entity';

import { AccountingReconciliationService } from './accounting-reconciliation.service';

describe('AccountingReconciliationService', () => {
  const openInvoices = [
    {
      id: 'inv-1',
      number: 'INV-2026-00042',
      balance: '119.00',
      party: 'u1',
      reference: 'RF18INV2026000423F2A',
      currency: 'EUR',
      name: 'Fischer GmbH',
    },
    {
      id: 'inv-2',
      number: 'INV-2026-00043',
      balance: '50.00',
      party: 'u2',
      reference: null,
      currency: 'EUR',
      name: 'Acme BV',
    },
  ];
  const rules: unknown[] = [];
  let previousSettlements: Array<Record<string, unknown>> = [];
  let previousDirectEntries = 0;
  let txRow: Record<string, unknown>;
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const txRepo = {
    findOne: jest.fn(async () => txRow),
    update: jest.fn(),
    createQueryBuilder: () => {
      const qb = { where: () => qb, setLock: () => qb, getOne: async () => txRow };

      return qb;
    },
    findOneOrFail: jest.fn(async () => txRow),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === AccountingBankTransactionEntity
        ? txRepo
        : entity === AccountingFinancialAccountEntity
          ? { findOneOrFail: async () => ({ id: 'fa-1', ledgerAccountNumber: '1200', tenantId: 'acme' }) }
          : entity === DocumentSettlementEntity
            ? { find: async () => previousSettlements }
            : entity === AccountingJournalEntryEntity
              ? {
                  createQueryBuilder: () => {
                    const qb = { where: () => qb, getCount: async () => previousDirectEntries };

                    return qb;
                  },
                }
              : { find: async () => rules },
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push({ sql, params });

      return sql.includes('JOIN users') ? [{ tenant_id: params[0] === 'inv-foreign' ? 'other' : 'acme' }] : [];
    }),
  };
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push({ sql, params });

      return sql.includes('FROM billing_invoices') ? openInvoices : [];
    }),
    getRepository: (entity: unknown) => manager.getRepository(entity),
    transaction: async (run: (m: unknown) => unknown) => await run(manager),
  };
  const config = { getConfig: () => ({ autoMatchThreshold: 0.9 }), isEnabled: () => true };
  const settlements = { apply: jest.fn() };
  const service = new AccountingReconciliationService(
    dataSource as never,
    config as never,
    settlements as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const baseTx = {
    id: 'bt-1',
    financialAccountId: 'fa-1',
    tenantId: 'acme',
    status: 'booked',
    bookingDate: '2026-03-12',
    valueDate: '2026-03-12',
    amount: '119.00',
    currency: 'EUR',
    matchStatus: 'unmatched',
    remittance: null,
    endToEndId: null,
    structuredReference: null,
    counterpartyName: null,
    counterpartyIban: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    queries.length = 0;
    txRow = { ...baseTx };
    previousSettlements = [];
    previousDirectEntries = 0;
  });

  it('matches the structured RF reference with full confidence', async () => {
    const [best] = await service.suggest({ ...baseTx, structuredReference: 'RF18INV2026000423F2A' } as never);

    expect(best).toEqual(
      expect.objectContaining({
        score: 1,
        targets: [{ type: 'invoice', id: 'inv-1', number: 'INV-2026-00042', amount: 119 }],
      }),
    );
  });

  it('finds the invoice number inside free remittance text (separators ignored) and penalizes amount mismatches', async () => {
    const [exact] = await service.suggest({ ...baseTx, remittance: 'Rechnung INV 2026/00042 danke' } as never);
    const [partial] = await service.suggest({ ...baseTx, amount: '100.00', remittance: 'INV-2026-00042' } as never);

    expect(exact).toEqual(expect.objectContaining({ score: 0.9 }));
    expect(partial.score).toBeCloseTo(0.75);
  });

  it('restricts document candidates to the bank account tenant', async () => {
    await service.suggest(baseTx as never);

    const invoiceQuery = queries.find((q) => q.sql.includes('FROM billing_invoices'))!;

    expect(invoiceQuery.sql).toContain('u.tenant_id = $2');
    expect(invoiceQuery.params).toEqual(['EUR', 'acme']);
  });

  it('refuses matches whose amounts do not add up or that target another tenant', async () => {
    await expect(
      service.apply('bt-1', [{ type: 'invoice', id: 'inv-1', amount: 100 }], 'admin'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.apply('bt-1', [{ type: 'invoice', id: 'inv-foreign', amount: 119 }], 'admin')).rejects.toThrow(
      /another tenant/,
    );
    expect(settlements.apply).not.toHaveBeenCalled();
  });

  it('settles matched invoices with the bank transaction as source', async () => {
    await service.apply('bt-1', [{ type: 'invoice', id: 'inv-1', amount: 119 }], 'admin');

    expect(settlements.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: 'inv-1',
        type: 'payment',
        amount: 119,
        bankTransactionId: 'bt-1',
        sourceRef: 'bank:bt-1:inv-1',
      }),
      manager,
    );
    expect(txRepo.update).toHaveBeenCalledWith('bt-1', expect.objectContaining({ matchStatus: 'matched' }));
  });

  it('never reconciles a transaction twice', async () => {
    txRow = { ...baseTx, matchStatus: 'matched' };

    await expect(service.apply('bt-1', [{ type: 'invoice', id: 'inv-1', amount: 119 }], 'admin')).rejects.toThrow(
      /already reconciled/,
    );
  });

  it('only matches invoice numbers and payment references as whole tokens', async () => {
    // INV-2026-0004 is a prefix of INV-2026-00042 and must not be suggested for it (and vice versa).
    const shorter = { ...openInvoices[1], id: 'inv-short', number: 'INV-2026-0004', balance: '119.00' };

    openInvoices.push(shorter);

    try {
      const suggestions = await service.suggest({ ...baseTx, remittance: 'INV-2026-00042 thanks' } as never);

      expect(suggestions.map((s) => s.targets[0])).toEqual([expect.objectContaining({ id: 'inv-1' })]);

      const none = await service.suggest({ ...baseTx, remittance: 'Ref RF18INV2026000423F2AX' } as never);

      expect(none.find((s) => s.targets[0].type === 'invoice' && s.targets[0].id === 'inv-1')).toBeUndefined();
    } finally {
      openInvoices.pop();
    }
  });

  it("matches the customer's purchase order quoted in the remittance when it identifies one open invoice", async () => {
    const withPo = {
      ...openInvoices[1],
      id: 'inv-po',
      number: 'INV-2026-00050',
      balance: '119.00',
      order_reference: 'PO-4711-A',
    };

    openInvoices.push(withPo);

    try {
      const [best] = await service.suggest({ ...baseTx, remittance: 'Bestellung PO 4711 A' } as never);

      expect(best).toEqual(
        expect.objectContaining({
          score: 0.85,
          reasons: ['order reference in remittance', 'exact amount'],
          targets: [expect.objectContaining({ id: 'inv-po' })],
        }),
      );
    } finally {
      openInvoices.pop();
    }
  });

  it('ignores order references shared by several open invoices or shorter than five characters', async () => {
    const shared = [
      { ...openInvoices[1], id: 'inv-po-1', number: 'INV-2026-00051', balance: '119.00', order_reference: 'PO-9000' },
      { ...openInvoices[1], id: 'inv-po-2', number: 'INV-2026-00052', balance: '119.00', order_reference: 'po 9000' },
      { ...openInvoices[1], id: 'inv-po-3', number: 'INV-2026-00053', balance: '119.00', order_reference: 'PO1' },
    ];

    openInvoices.push(...shared);

    try {
      const suggestions = await service.suggest({ ...baseTx, remittance: 'PO-9000 and PO1' } as never);

      expect(suggestions.filter((s) => s.reasons.includes('order reference in remittance'))).toEqual([]);
    } finally {
      openInvoices.splice(openInvoices.length - shared.length, shared.length);
    }
  });

  it('selects the order reference of open supplier invoices for outgoing payments', async () => {
    await service.suggest({ ...baseTx, amount: '-50.00' } as never);

    expect(queries.find((q) => q.sql.includes('FROM billing_supplier_invoices'))?.sql).toContain(
      's.our_order_reference AS order_reference',
    );
  });

  it('refuses to reconcile, ignore or unmatch a superseded (replaced / duplicate) line', async () => {
    txRow = { ...baseTx, matchStatus: 'superseded' };

    await expect(service.apply('bt-1', [{ type: 'invoice', id: 'inv-1', amount: 119 }], 'admin')).rejects.toThrow(
      /replaced by or duplicates/,
    );
    await expect(service.ignore('bt-1', 'admin')).rejects.toThrow(/replaced by or duplicates/);
    await expect(service.unmatch('bt-1', 'admin')).rejects.toThrow(/replaced by or duplicates/);
    expect(settlements.apply).not.toHaveBeenCalled();
  });

  it('uses fresh settlement keys when a line is matched again after an unmatch', async () => {
    previousSettlements = [{ id: 's-1', documentId: 'inv-1', bankTransactionId: 'bt-1', reversesSettlementId: null }];

    await service.apply('bt-1', [{ type: 'invoice', id: 'inv-1', amount: 119 }], 'admin');

    expect(settlements.apply).toHaveBeenCalledWith(
      expect.objectContaining({ sourceRef: 'bank:bt-1:inv-1:2' }),
      manager,
    );
  });

  describe('direct bookings', () => {
    const journal = { post: jest.fn(async () => ({ entry: { id: 'je-1' } })) };
    const charts = {
      findAccountByNumber: jest.fn(async (_chart: string, number: string) => ({ id: `acc-${number}`, isActive: true })),
      findTaxCode: jest.fn(async () => null),
    };
    const fiscalYears = { resolvePostingTarget: jest.fn(async () => ({ fiscalYear: { chartId: 'chart-1' } })) };
    const direct = new AccountingReconciliationService(
      dataSource as never,
      config as never,
      settlements as never,
      journal as never,
      charts as never,
      fiscalYears as never,
    );

    it('balances a payment split into an invoice and a fee account (bank line = account targets only)', async () => {
      txRow = { ...baseTx, amount: '100.00' };

      await direct.apply(
        'bt-1',
        [
          { type: 'invoice', id: 'inv-1', amount: 97 },
          { type: 'account', accountNumber: '4970', amount: 3 },
        ],
        'admin',
      );

      const input = (journal.post.mock.calls[0] as unknown[])[0] as {
        lines: Array<{ debit?: number; credit?: number }>;
        idempotencyKey: string;
      };
      const debit = input.lines.reduce((s, l) => s + (l.debit ?? 0), 0);
      const credit = input.lines.reduce((s, l) => s + (l.credit ?? 0), 0);

      expect(debit).toBe(3);
      expect(credit).toBe(3);
      expect(input.idempotencyKey).toBe('bank_transaction:bt-1:direct');
      expect(settlements.apply).toHaveBeenCalledWith(expect.objectContaining({ amount: 97 }), manager);
    });

    it('converts account bookings of a line in another currency into the functional currency', async () => {
      const fx = { getRate: jest.fn(async () => ({ rate: 1.25, rateDate: '2026-03-12', source: 'ecb' })) };
      const withFx = new AccountingReconciliationService(
        dataSource as never,
        config as never,
        settlements as never,
        journal as never,
        charts as never,
        fiscalYears as never,
        fx as never,
      );

      txRow = { ...baseTx, amount: '-10.01', currency: 'USD' };

      await withFx.apply(
        'bt-1',
        [
          { type: 'account', accountNumber: '4970', amount: -7.01 },
          { type: 'account', accountNumber: '1460', amount: -3 },
        ],
        'admin',
      );

      expect(fx.getRate).toHaveBeenCalledWith('USD', '2026-03-12', manager);

      const input = (journal.post.mock.calls.at(-1) as unknown[])[0] as {
        currency: string;
        fxRate: number;
        lines: Array<{ accountId: string; debit?: number; credit?: number; originalAmount?: number }>;
      };

      expect(input.currency).toBe('USD');
      expect(input.fxRate).toBe(1.25);
      expect(input.lines).toEqual([
        expect.objectContaining({
          accountId: 'acc-1200',
          credit: 8.01,
          originalAmount: -10.01,
          originalCurrency: 'USD',
        }),
        expect.objectContaining({ accountId: 'acc-4970', debit: 5.61, originalAmount: 7.01, originalCurrency: 'USD' }),
        expect.objectContaining({ accountId: 'acc-1460', debit: 2.4, originalAmount: 3, originalCurrency: 'USD' }),
      ]);
      expect(input.lines[0].debit).toBeUndefined();
    });

    it('clears exchange residues of clearing accounts touched by a foreign booking', async () => {
      const fx = { getRate: jest.fn(async () => ({ rate: 1.25, rateDate: '2026-03-12', source: 'ecb' })) };
      const fxClearing = { clearResidues: jest.fn(async () => []) };
      const clearingCharts = {
        ...charts,
        findAccountByNumber: jest.fn(async (_chart: string, number: string) => ({
          id: `acc-${number}`,
          number,
          isActive: true,
          role: number === '1460' ? 'cash_in_transit' : null,
        })),
      };
      const withFx = new AccountingReconciliationService(
        dataSource as never,
        config as never,
        settlements as never,
        journal as never,
        clearingCharts as never,
        fiscalYears as never,
        fx as never,
        fxClearing as never,
      );

      txRow = { ...baseTx, amount: '100.00', currency: 'USD' };
      await withFx.apply('bt-1', [{ type: 'account', accountNumber: '1460', amount: 100 }], 'admin');

      expect(fxClearing.clearResidues).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({
          chartId: 'chart-1',
          accountNumbers: ['1460'],
          currency: 'USD',
          date: '2026-03-12',
          tenantId: 'acme',
          triggerEntryId: 'je-1',
          sourceId: 'bt-1',
        }),
      );

      fxClearing.clearResidues.mockClear();
      txRow = { ...baseTx, amount: '100.00' };
      await withFx.apply('bt-1', [{ type: 'account', accountNumber: '1460', amount: 100 }], 'admin');

      // Same currency: no FX check at all.
      expect(fxClearing.clearResidues).not.toHaveBeenCalled();
    });

    describe('foreign payout received in the functional currency', () => {
      const fxClearing = { clearResidues: jest.fn(async () => []) };
      const payoutCharts = {
        ...charts,
        findAccountByNumber: jest.fn(async (_chart: string, number: string) => ({
          id: `acc-${number}`,
          number,
          isActive: true,
          role: number === '1460' ? 'cash_in_transit' : null,
        })),
      };
      const reverse = jest.fn(async () => ({ entry: { id: 'rev' }, created: true }));
      const payoutJournal = { ...journal, reverse };
      const build = () =>
        new AccountingReconciliationService(
          dataSource as never,
          config as never,
          settlements as never,
          payoutJournal as never,
          payoutCharts as never,
          fiscalYears as never,
          { getRate: jest.fn() } as never,
          fxClearing as never,
        );
      const payouts: Record<string, Record<string, unknown>> = {
        'po-usd-1': { id: 'po-usd-1', amount: '-100.00', currency: 'USD', cleared: false },
        'po-usd-2': { id: 'po-usd-2', amount: '-50.00', currency: 'USD', cleared: false },
        'po-eur': { id: 'po-eur', amount: '-80.00', currency: 'EUR', cleared: false },
        'po-done': { id: 'po-done', amount: '-10.00', currency: 'USD', cleared: true },
      };

      beforeEach(() => {
        fxClearing.clearResidues.mockClear();
        journal.post.mockClear();
        reverse.mockClear();
        (manager.query as jest.Mock).mockImplementation(async (sql: string, params: unknown[]) => {
          queries.push({ sql, params });

          if (sql.includes("bt.booking_text = 'payout'")) {
            return payouts[String(params[0])] ? [payouts[String(params[0])]] : [];
          }

          if (sql.includes('fx_residue:') || String(params?.[0] ?? '').startsWith('fx_residue:')) {
            return [{ id: 'je-fx-1' }];
          }

          return [];
        });
      });

      afterAll(() => {
        manager.query.mockImplementation(async (sql: string, params: unknown[]) => {
          queries.push({ sql, params });

          return sql.includes('JOIN users') ? [{ tenant_id: params[0] === 'inv-foreign' ? 'other' : 'acme' }] : [];
        });
      });

      it('carries the original amount of each payout on its own transit line, links it and clears the USD residue', async () => {
        txRow = { ...baseTx, amount: '138.00', currency: 'EUR' };

        await build().apply(
          'bt-1',
          [
            { type: 'account', accountNumber: '1460', amount: 92, payoutTransactionId: 'po-usd-1' },
            { type: 'account', accountNumber: '1460', amount: 46, payoutTransactionId: 'po-usd-2' },
          ],
          'admin',
        );

        const input = (journal.post.mock.calls.at(-1) as unknown[])[0] as {
          lines: Array<Record<string, unknown>>;
          links: Array<Record<string, unknown>>;
        };

        expect(input.lines).toEqual([
          { accountId: 'acc-1200', debit: 138, tenantId: 'acme' },
          expect.objectContaining({ accountId: 'acc-1460', credit: 92, originalAmount: -100, originalCurrency: 'USD' }),
          expect.objectContaining({ accountId: 'acc-1460', credit: 46, originalAmount: -50, originalCurrency: 'USD' }),
        ]);
        expect(input.links).toEqual([
          { linkType: 'bank_transaction', targetId: 'bt-1', role: 'source' },
          { linkType: 'bank_transaction', targetId: 'po-usd-1', role: 'settles' },
          { linkType: 'bank_transaction', targetId: 'po-usd-2', role: 'settles' },
        ]);
        expect(fxClearing.clearResidues).toHaveBeenCalledTimes(1);
        expect(fxClearing.clearResidues).toHaveBeenCalledWith(
          manager,
          expect.objectContaining({ accountNumbers: ['1460'], currency: 'USD', triggerEntryId: 'je-1' }),
        );
      });

      it('books a payout in the currency of the bank line as before', async () => {
        txRow = { ...baseTx, amount: '80.00', currency: 'EUR' };

        await build().apply(
          'bt-1',
          [{ type: 'account', accountNumber: '1460', amount: 80, payoutTransactionId: 'po-eur' }],
          'admin',
        );

        const input = (journal.post.mock.calls.at(-1) as unknown[])[0] as {
          lines: Array<Record<string, unknown>>;
          links: unknown[];
        };

        expect(input.lines[1]).not.toHaveProperty('originalAmount');
        expect(input.links).toHaveLength(1);
        expect(fxClearing.clearResidues).not.toHaveBeenCalled();
      });

      it('suggests the open foreign payout by its reference or a unique converted amount', async () => {
        const payoutRows = [
          {
            id: 'po-usd-1',
            amount: '-100.00',
            currency: 'USD',
            payout_ref: 'po_123',
            converted: '92.10',
            transit_number: '1460',
          },
          {
            id: 'po-usd-2',
            amount: '-500.00',
            currency: 'USD',
            payout_ref: 'po_456',
            converted: '460.00',
            transit_number: '1460',
          },
        ];
        const original = dataSource.query.getMockImplementation();

        dataSource.query.mockImplementation(async (sql: string) =>
          sql.includes("bt.booking_text = 'payout'") ? (payoutRows as never) : ([] as never),
        );

        try {
          const byAmount = await build().suggest({ ...baseTx, amount: '92.00', remittance: 'STRIPE PAYOUT' } as never);

          expect(byAmount[0].targets).toEqual([
            expect.objectContaining({
              type: 'account',
              accountNumber: '1460',
              amount: 92,
              payoutTransactionId: 'po-usd-1',
            }),
          ]);

          const byRef = await build().suggest({ ...baseTx, amount: '470.00', remittance: 'STRIPE po_456' } as never);

          expect(byRef[0].targets[0]).toEqual(expect.objectContaining({ payoutTransactionId: 'po-usd-2' }));
          expect(byRef[0].reasons).toContain('payout reference');
        } finally {
          dataSource.query.mockImplementation(original!);
        }
      });

      it('rejects a payout that is already cleared or unknown', async () => {
        txRow = { ...baseTx, amount: '10.00', currency: 'EUR' };

        for (const id of ['po-done', 'po-missing']) {
          await expect(
            build().apply(
              'bt-1',
              [{ type: 'account', accountNumber: '1460', amount: 10, payoutTransactionId: id }],
              'admin',
            ),
          ).rejects.toThrow(/not an open processor payout/);
        }
      });

      it('reverses the exchange differences when the match is undone', async () => {
        txRow = { ...baseTx, matchStatus: 'booked', journalEntryId: 'je-1' };
        previousSettlements = [];

        await build().unmatch('bt-1', 'admin');

        expect(reverse).toHaveBeenNthCalledWith(1, 'je-1', expect.anything(), manager);
        expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('idempotency_key LIKE $1'), [
          'fx_residue:je-1:%',
        ]);
        expect(reverse).toHaveBeenNthCalledWith(2, 'je-fx-1', expect.anything(), manager);
      });
    });

    it('books lines in the functional currency unchanged', async () => {
      const fx = { getRate: jest.fn() };
      const withFx = new AccountingReconciliationService(
        dataSource as never,
        config as never,
        settlements as never,
        journal as never,
        charts as never,
        fiscalYears as never,
        fx as never,
      );

      txRow = { ...baseTx, amount: '-3.00' };
      await withFx.apply('bt-1', [{ type: 'account', accountNumber: '4970', amount: -3 }], 'admin');

      const input = (journal.post.mock.calls.at(-1) as unknown[])[0] as Record<string, unknown> & {
        lines: Array<Record<string, unknown>>;
      };

      expect(fx.getRate).not.toHaveBeenCalled();
      expect(input).not.toHaveProperty('fxRate');
      expect(input.lines).toEqual([
        { accountId: 'acc-1200', credit: 3, tenantId: 'acme' },
        expect.objectContaining({ accountId: 'acc-4970', debit: 3 }),
      ]);
      expect(input.lines[1]).not.toHaveProperty('originalAmount');
    });

    it('uses a fresh journal key when re-booked after an unmatch', async () => {
      previousDirectEntries = 1;

      await direct.apply('bt-1', [{ type: 'account', accountNumber: '4970', amount: 119 }], 'admin');

      expect(journal.post).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'bank_transaction:bt-1:direct:2' }),
        manager,
      );
    });
  });

  it('rejects learned rules that point at a non-existing target', async () => {
    await expect(
      service.createRule(
        { kind: 'iban', pattern: 'DE89370400440532013000', targetType: 'account', targetId: '9999' },
        'admin',
      ),
    ).rejects.toThrow(/Unknown account 9999/);
    expect(queries.some((q) => q.sql.includes('FROM billing_accounting_accounts') && q.params[0] === '9999')).toBe(
      true,
    );
  });

  it('keeps AccountingMatchRuleEntity import used', () => {
    expect(AccountingMatchRuleEntity).toBeDefined();
  });
});
