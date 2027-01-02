import { assertAccountingForSpool } from './accounting-spool.utils';

describe('assertAccountingForSpool', () => {
  it('ends jobs when accounting is switched off', () => {
    expect(() => assertAccountingForSpool({ isEnabled: () => true } as never)).not.toThrow();
    expect(() => assertAccountingForSpool({ isEnabled: () => false } as never)).toThrow('Accounting is not enabled');
  });
});
