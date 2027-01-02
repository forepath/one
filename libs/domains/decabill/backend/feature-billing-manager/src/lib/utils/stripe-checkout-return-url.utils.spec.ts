import { buildStripeCheckoutReturnUrl } from './stripe-checkout-return-url.utils';

describe('buildStripeCheckoutReturnUrl', () => {
  const params = { subscriptionId: 'sub-1', invoiceRefId: 'inv-1' };

  it('leads back to the console of the tenant, with the path of the configured address', () => {
    expect(
      buildStripeCheckoutReturnUrl(
        'https://billing.acme.example',
        'success',
        params,
        'http://old.example/paid?payment=success',
      ),
    ).toBe('https://billing.acme.example/paid?payment=success&subscriptionId=sub-1&invoiceRefId=inv-1');
  });

  it('also tells an empty subscription', () => {
    expect(
      buildStripeCheckoutReturnUrl(
        'https://billing.acme.example',
        'cancel',
        { ...params, subscriptionId: '' },
        'http://old.example/invoices?payment=cancel',
      ),
    ).toBe('https://billing.acme.example/invoices?payment=cancel&subscriptionId=&invoiceRefId=inv-1');
  });

  it.each([undefined, '', 'not an address'])('uses the page of the invoices for "%s"', (configured) => {
    expect(buildStripeCheckoutReturnUrl('https://billing.example', 'success', params, configured)).toBe(
      'https://billing.example/invoices?payment=success&subscriptionId=sub-1&invoiceRefId=inv-1',
    );
  });
});
