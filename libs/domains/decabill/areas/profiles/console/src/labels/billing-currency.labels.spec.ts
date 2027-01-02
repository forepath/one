import { billingCurrencyLockedLabel, customerCurrencyBlockerLabel } from './billing-currency.labels';

it('says why the currency is locked', () => {
  expect(billingCurrencyLockedLabel()).toBe('The billing currency cannot be changed while something is still open');
});

it('names what is still open', () => {
  expect(customerCurrencyBlockerLabel('invoices')).toBe('Invoices with an open balance or credit');
  expect(customerCurrencyBlockerLabel('other' as never)).toBe('other');
});
