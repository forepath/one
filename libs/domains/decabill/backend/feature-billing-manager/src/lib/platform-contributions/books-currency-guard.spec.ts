import { Test } from '@nestjs/testing';

import { AccountingBooksCurrencyService } from '../accounting/services/accounting-books-currency.service';

import { BooksCurrencyGuard } from './books-currency-guard';

describe('BooksCurrencyGuard', () => {
  const books = { assertSettingChange: jest.fn() };
  const createGuard = async (providers = [{ provide: AccountingBooksCurrencyService, useValue: books }]) => {
    const module = await Test.createTestingModule({ providers: [BooksCurrencyGuard, ...providers] }).compile();

    return module.get(BooksCurrencyGuard);
  };

  beforeEach(() => jest.resetAllMocks());

  it('looks at everything that decides which tenants share the books', async () => {
    expect([...(await createGuard()).keys]).toEqual([
      'BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY',
      'BILLING_ACCOUNTING_ENABLED',
      'BILLING_ISSUER_NAME',
      'BILLING_ISSUER_ADDRESS_LINE1',
      'BILLING_ISSUER_POSTAL_CODE',
      'BILLING_ISSUER_CITY',
      'BILLING_ISSUER_COUNTRY',
    ]);
  });

  it('passes a new value and a reset on', async () => {
    const guard = await createGuard();
    const key = 'BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY';

    guard.assertChange({ key, level: 'tenant', tenantId: 'tenant-a', value: 'CHF' });
    guard.assertChange({ key, level: 'global', tenantId: null, value: null });

    expect(books.assertSettingChange.mock.calls).toEqual([
      [{ key, level: 'tenant', tenantId: 'tenant-a', value: 'CHF' }],
      [{ key, level: 'global', value: null }],
    ]);
  });

  it('refuses what accounting refuses, and never lets a change pass without accounting', async () => {
    const change = { key: 'BILLING_ACCOUNTING_ENABLED', level: 'global', tenantId: null, value: 'true' } as const;

    books.assertSettingChange.mockImplementation(() => {
      throw new Error('different currencies');
    });
    const [guard, guardWithoutBooks] = [await createGuard(), await createGuard([])];

    expect(() => guard.assertChange(change)).toThrow('different currencies');
    expect(() => guardWithoutBooks.assertChange(change)).toThrow();
  });
});
