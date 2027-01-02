import { hasSidebar, isCheckoutUrl } from './frame-url.utils';

describe('hasSidebar', () => {
  it.each([
    '/dashboard',
    '/de/orders/articles',
    '/documents/d1',
    '/cloud-accounts',
    '/administration/billing',
    '/packages',
    '/queues/billing',
    '/apps',
    '/mcp',
    '/settings/security',
    '/addons/samples',
  ])('shows it on %s', (url) => expect(hasSidebar(url)).toBe(true));

  it.each(['/', '/login', '/authorize', '/withdrawal', '/sign/token', '/verify'])('hides it on %s', (url) =>
    expect(hasSidebar(url)).toBe(false),
  );
});

describe('isCheckoutUrl', () => {
  it('matches the checkout page with or without query string and fragment', () => {
    expect(isCheckoutUrl('/orders/checkout')).toBe(true);
    expect(isCheckoutUrl('/orders/checkout/')).toBe(true);
    expect(isCheckoutUrl('/orders/checkout?x=1#top')).toBe(true);
  });

  it('does not match other order pages', () => {
    expect(isCheckoutUrl('/orders/articles')).toBe(false);
    expect(isCheckoutUrl('/orders/subscriptions?editCartItem=1')).toBe(false);
    expect(isCheckoutUrl('/orders/checkout-help')).toBe(false);
  });
});
