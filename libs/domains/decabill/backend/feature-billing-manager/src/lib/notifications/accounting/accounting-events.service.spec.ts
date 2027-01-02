import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { AccountingEventsService } from './accounting-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('AccountingEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes DATEV export events without client id', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new AccountingEventsService(createEvents(dispatcher));

    publisher.publishDatevExport('datev_export.completed', {
      id: 'exp-1',
      scope: 'tenant',
      tenantId: 'default',
      periodYear: 2026,
      periodMonth: 6,
      status: 'completed',
      fileName: 'datev-export-2026-06.zip',
      bookingCount: 12,
      invoiceCount: 4,
      debtorCount: 3,
      includedTenantIds: ['default'],
      triggeredBy: 'scheduler',
      startedAt: new Date('2026-07-01T08:00:00.000Z'),
      completedAt: new Date('2026-07-01T08:05:00.000Z'),
      createdAt: new Date('2026-07-01T08:00:00.000Z'),
      updatedAt: new Date('2026-07-01T08:05:00.000Z'),
    } as never);

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'datev_export.completed',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: expect.objectContaining({
        id: 'exp-1',
        periodYear: 2026,
        periodMonth: 6,
        bookingCount: 12,
        fileName: 'datev-export-2026-06.zip',
      }),
    });
  });

  it('publishes debtor range exhausted without client id', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new AccountingEventsService(createEvents(dispatcher));

    publisher.publishDebtorRangeExhausted({
      tenantId: 'default',
      nextCandidate: 70000,
      rangeStart: 10000,
      rangeEnd: 69999,
      allocationScope: '__shared__',
    });

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'datev.debtor_range_exhausted',
      scopeKey: 'tenant-a',
      clientId: undefined,
      data: {
        tenantId: 'default',
        nextCandidate: 70000,
        rangeStart: 10000,
        rangeEnd: 69999,
        allocationScope: '__shared__',
      },
    });
  });

  describe('documents, letters, spool jobs and accounting', () => {
    const setup = () => {
      const dispatcher = { publish: jest.fn() };
      const publisher = new AccountingEventsService(createEvents(dispatcher));
      const calls = () => (dispatcher.publish as jest.Mock).mock.calls;
      const last = () =>
        calls()[calls().length - 1]?.[0] as {
          type: string;
          scopeKey: string;
          clientId?: string;
          data: Record<string, unknown>;
        };

      return { publisher, last };
    };

    it('publishes accounting events without counterparty data or texts', () => {
      const { publisher, last } = setup();

      publisher.publishAccountingBankTransaction(
        'accounting.bank_transaction.matched',
        {
          id: 'bt-1',
          tenantId: null,
          financialAccountId: 'fa-1',
          importId: 'imp-1',
          bookingDate: '2026-12-01',
          valueDate: null,
          amount: '119.00',
          currency: 'EUR',
          matchStatus: 'matched',
          journalEntryId: null,
          counterpartyName: 'Jane Doe',
          counterpartyIban: 'DE00123',
          remittance: 'INV-1 thanks',
        } as never,
        { matchMode: 'rule', targets: [{ type: 'invoice', id: 'inv-1' }], userId: null },
      );

      expect(last().data).toEqual({
        tenantId: null,
        transactionId: 'bt-1',
        financialAccountId: 'fa-1',
        importId: 'imp-1',
        bookingDate: '2026-12-01',
        valueDate: null,
        amount: 119,
        currency: 'EUR',
        matchStatus: 'matched',
        matchMode: 'rule',
        targets: [{ type: 'invoice', id: 'inv-1' }],
        journalEntryId: null,
        userId: null,
      });

      publisher.publishAccountingBankImport('accounting.bank_import.failed', {
        id: 'imp-1',
        tenantId: 'tenant-a',
        fileName: 'statement.csv',
        errorMessage: 'Line 3: Jane Doe',
        status: 'failed',
        statementCount: 0,
        transactionCount: 0,
        duplicateCount: 0,
        matchedCount: 0,
      } as never);
      expect(last().data).not.toHaveProperty('fileName');
      expect(last().data).not.toHaveProperty('errorMessage');

      publisher.publishAccountingJournalEntry('accounting.journal_entry.posted', {
        id: 'je-1',
        entryNumber: 7,
        total: '10.50',
        description: 'Private text',
        tenantId: 'tenant-a',
      } as never);
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'accounting.journal_entry.posted',
          data: expect.objectContaining({ total: 10.5 }),
        }),
      );
      expect(last().data).not.toHaveProperty('description');

      publisher.publishAccountingAccount('accounting.account.created', {
        id: 'acc-1',
        chartId: 'chart-1',
        number: '1200',
        name: 'Bank',
        type: 'asset',
        isActive: true,
        isAutomatic: false,
      } as never);
      expect(last().data).not.toHaveProperty('name');

      publisher.publishAccountingChart(
        'accounting.chart.accounts_imported',
        { id: 'chart-1', code: 'SKR03' } as never,
        {
          count: 12,
        },
      );
      expect(last().data).toEqual(expect.objectContaining({ chartId: 'chart-1', count: 12 }));

      publisher.publishAccountingFinancialAccountSyncFailed(
        { id: 'fa-1', tenantId: null, kind: 'processor', processor: 'stripe', currency: 'EUR', iban: 'DE00' } as never,
        'processor_sync_failed',
      );
      expect(last().data).toEqual(expect.objectContaining({ errorCode: 'processor_sync_failed' }));
      expect(last().data).not.toHaveProperty('iban');
    });
  });
});
