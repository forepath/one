import { DOMAIN_SETTINGS } from './domain-manager.settings';

const LEAD = 'BILLING_DOMAIN_RENEWAL_LEAD_DAYS';
const BALANCE = 'BILLING_DOMAIN_MIN_BALANCE';

describe('DOMAIN_SETTINGS', () => {
  const clear = (): void => {
    delete process.env[LEAD];
    delete process.env[BALANCE];
  };

  beforeEach(clear);
  afterAll(clear);

  it('renews 14 days before the expiry and never warns about a balance', () => {
    expect(DOMAIN_SETTINGS.values.renewalLeadDays).toBe(14);
    expect(DOMAIN_SETTINGS.values.minBalance).toBe(0);
  });

  it.each([
    ['2', 2],
    ['60', 60],
    ['1', 14],
    ['61', 14],
    ['7.5', 14],
    ['soon', 14],
  ])('reads %s days as %d', (raw, expected) => {
    process.env[LEAD] = raw;

    expect(DOMAIN_SETTINGS.values.renewalLeadDays).toBe(expected);
  });

  it.each([
    ['100.5', 100.5],
    ['-5', 0],
    ['much', 0],
  ])('reads a balance of %s as %d', (raw, expected) => {
    process.env[BALANCE] = raw;

    expect(DOMAIN_SETTINGS.values.minBalance).toBe(expected);
  });
});
