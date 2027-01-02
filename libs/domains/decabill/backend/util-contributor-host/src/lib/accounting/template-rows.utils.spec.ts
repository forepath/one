import { AccountingAccountRole, AccountingAccountType } from './constants/accounting.constants';
import { buildAccounts } from './template-rows.utils';

describe('buildAccounts', () => {
  it('only contains what a row names', () => {
    expect(buildAccounts([['1000', 'Cash', AccountingAccountType.ASSET, 'A.1']])).toEqual([
      { number: '1000', name: 'Cash', type: AccountingAccountType.ASSET, statementPosition: 'A.1' },
    ]);
  });

  it('puts the position for cash accounting next to the other codes', () => {
    expect(
      buildAccounts([
        [
          '8400',
          'Revenue',
          AccountingAccountType.REVENUE,
          'P.1',
          AccountingAccountRole.BANK,
          'OUT_STD',
          '112',
          { datev: '8400' },
        ],
      ]),
    ).toEqual([
      {
        number: '8400',
        name: 'Revenue',
        type: AccountingAccountType.REVENUE,
        role: AccountingAccountRole.BANK,
        statementPosition: 'P.1',
        automaticTaxCode: 'OUT_STD',
        externalCodes: { datev: '8400', cashBasis: '112' },
      },
    ]);
  });
});
