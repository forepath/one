import { CustomerCurrencyChangeBlockedException } from './customer-currency-change-blocked-exception.utils';

describe('CustomerCurrencyChangeBlockedException', () => {
  it('names what has to be closed', () => {
    const error = new CustomerCurrencyChangeBlockedException([
      { reason: 'open_positions', count: 2 },
      { reason: 'offers', count: 1 },
    ]);

    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'The billing currency can only be changed while nothing is open (2 open positions, 1 offers)',
      blockers: [
        { reason: 'open_positions', count: 2 },
        { reason: 'offers', count: 1 },
      ],
    });
  });
});
