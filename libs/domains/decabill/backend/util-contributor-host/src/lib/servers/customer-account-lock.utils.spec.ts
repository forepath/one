import { customerAccountLocked } from './customer-account-lock.utils';

describe('customerAccountLocked', () => {
  it('answers 403 with a code that the console knows', () => {
    const error = customerAccountLocked();

    expect(error.getStatus()).toBe(403);
    expect(error.getResponse()).toMatchObject({ code: 'customer_account_locked' });
  });
});
