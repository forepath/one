import { AccountingAccountRole as R } from '@forepath/decabill/backend/util-contributor-host';

import { JournalSourceType } from '../constants/accounting.constants';

import { AccountingFxClearingService } from './accounting-fx-clearing.service';

describe('AccountingFxClearingService', () => {
  let balances: Record<string, { original: string; functional: string }>;
  const manager = {
    query: jest.fn(async (_sql: string, params: unknown[]) => [balances[String(params[0])]]),
  };
  const charts = {
    findAccountByNumber: jest.fn(async (_chart: string, number: string) => ({ id: `acc-${number}` })),
    requireAccountByRole: jest.fn(async (_chart: string, role: R) => ({ id: `acc-${role}` })),
  };
  const journal = { post: jest.fn(async () => ({ entry: { id: 'je-fx' }, created: true })) };
  const service = new AccountingFxClearingService(charts as never, journal as never);
  const input = {
    chartId: 'chart-1',
    accountNumbers: ['1460'],
    currency: 'usd',
    date: '2026-03-20',
    tenantId: 'acme',
    triggerEntryId: 'je-bank',
    sourceType: JournalSourceType.BANK_TRANSACTION,
    sourceId: 'bt-1',
  };
  const posted = () =>
    (journal.post.mock.calls[0] as unknown[])[0] as {
      idempotencyKey: string;
      lines: Array<Record<string, unknown>>;
    };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('books a credit residue on a cleared account as an exchange gain', async () => {
    // Payout 100 USD in at 1.25 (80.00), out at 1.20 (83.33): USD balance 0, 3.33 credit residue.
    balances = { '1460': { original: '0.00', functional: '-3.33' } };

    expect(await service.clearResidues(manager as never, input)).toEqual(['je-fx']);
    expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('UPPER(l.original_currency) = $2'), [
      '1460',
      'USD',
      'acme',
    ]);
    expect(charts.requireAccountByRole).toHaveBeenCalledWith('chart-1', R.FX_GAIN, manager);
    expect(posted().idempotencyKey).toBe('fx_residue:je-bank:1460');
    expect(posted().lines).toEqual([
      expect.objectContaining({ accountId: 'acc-1460', debit: 3.33, originalAmount: 0, originalCurrency: 'USD' }),
      expect.objectContaining({ accountId: 'acc-fx_gain', credit: 3.33 }),
    ]);
  });

  it('books a debit residue as an exchange loss', async () => {
    balances = { '1460': { original: '0', functional: '2.10' } };

    await service.clearResidues(manager as never, input);

    expect(charts.requireAccountByRole).toHaveBeenCalledWith('chart-1', R.FX_LOSS, manager);
    expect(posted().lines).toEqual([
      expect.objectContaining({ accountId: 'acc-1460', credit: 2.1 }),
      expect.objectContaining({ accountId: 'acc-fx_loss', debit: 2.1 }),
    ]);
  });

  it('leaves accounts alone while a foreign balance is open or nothing remains', async () => {
    balances = { '1460': { original: '25.00', functional: '20.00' }, '1361': { original: '0', functional: '0' } };

    expect(await service.clearResidues(manager as never, { ...input, accountNumbers: ['1460', '1361'] })).toEqual([]);
    expect(journal.post).not.toHaveBeenCalled();
  });
});
