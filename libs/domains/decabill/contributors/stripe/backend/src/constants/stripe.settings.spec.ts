import { STRIPE_SETTINGS } from './stripe.settings';

describe('STRIPE_SETTINGS', () => {
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it.each([
    [undefined, true],
    ['true', true],
    ['1', true],
    ['anything', true],
    ['false', false],
    [' FALSE ', false],
    ['0', false],
  ])('reads the fraud protection from %s', (value, enabled) => {
    if (value === undefined) delete process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED;
    else process.env.STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED = value;

    expect(STRIPE_SETTINGS.values.fraudProtectionEnabled).toBe(enabled);
  });
});
